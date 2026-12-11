"""テスト共通の部品。

時刻は 2026-11-24(火) 10:00 日本時間に固定する。受付ルールが「今日」基準のため、固定しないと結果が日によって変わる。
前提の曜日: 2026-11-22 は日曜、2026-11-29 は日曜、2026-12-01 は火曜。

DBは起動中のPostgreSQLを使う。接続先は環境変数 SHIFT_TEST_DATABASE_URL で変えられる。
"""

import os
from collections.abc import Iterator
from datetime import datetime
from uuid import uuid4

import psycopg
import pytest
from fastapi.testclient import TestClient
from psycopg import sql
from psycopg.conninfo import make_conninfo

from app.api.dependencies import get_now
from app.config import Settings
from app.domain.rules import JST
from app.domain.shift_inputs import ShiftChange
from app.main import create_app

FIXED_NOW = datetime(2026, 11, 24, 10, 0, tzinfo=JST)
# テスト用DBの既定の接続先。開発用のDB（shift）とは分ける。
DEFAULT_TEST_DATABASE_URL = "postgresql://localhost:5432/shift_test"

WORKER = "tanaka.taro@gmail.com"
OTHER_WORKER = "sato.jiro@gmail.com"
MANAGER = "tencho.hanako@gmail.com"

# 提出の入力で、時間を指定しないときに使うランチの標準的な時間（備考なし）。
LUNCH_TIMES = ShiftChange("11:00", "15:00", "")


class Clock:
    """テスト中に動かせる時計。"""

    def __init__(self) -> None:
        """時計を作る関数。最初は FIXED_NOW を指す。"""

        self.now = FIXED_NOW


def make_settings(database_url: str) -> Settings:
    """テスト用の設定を作る関数。開発用ログインと開発用データを有効にする。
    database_url: str テストごとのDBの接続先。
    戻り値: Settings テスト用の設定。
    """

    return Settings(
        database_url=database_url,
        # httpxのテストクライアントはhttpなので、Secureを付けるとCookieが送られない
        cookie_secure=False,
        dev_login_enabled=True,
        seed_dev_data=True,
        google_client_id="test-client-id",
    )


@pytest.fixture
def clock() -> Clock:
    """テスト中に動かせる時計を返す。"""

    return Clock()


@pytest.fixture
def database_url() -> Iterator[str]:
    """テストごとに空のスキーマ（DB内の独立した区画）を作り、そこを指す接続先を返す。"""

    # ブロック: 他のテストとぶつからない名前でスキーマを作る
    base_url = os.environ.get("SHIFT_TEST_DATABASE_URL", DEFAULT_TEST_DATABASE_URL)
    schema = sql.Identifier(f"test_{uuid4().hex}")
    with psycopg.connect(base_url, autocommit=True) as connection:
        connection.execute(sql.SQL("CREATE SCHEMA {}").format(schema))

    # ブロック: 接続すると、そのスキーマが使われる接続先を渡す
    yield make_conninfo(base_url, options=f"-c search_path={schema.as_string()}")

    # ブロック: スキーマをテーブルごと消す
    with psycopg.connect(base_url, autocommit=True) as connection:
        connection.execute(sql.SQL("DROP SCHEMA {} CASCADE").format(schema))


@pytest.fixture
def settings(database_url: str) -> Settings:
    """テスト用の設定を返す。"""

    return make_settings(database_url)


@pytest.fixture
def app(settings: Settings, clock: Clock):
    """現在時刻を時計に差し替えた、テスト用のアプリを返す。"""

    application = create_app(settings, google_verifier=lambda token, client_id: {})
    application.dependency_overrides[get_now] = lambda: clock.now
    return application


@pytest.fixture
def client(app) -> Iterator[TestClient]:
    """未ログインのクライアントを返す。"""

    with TestClient(app) as test_client:
        yield test_client


def login_client(app, email: str) -> TestClient:
    """開発用ログインでログインしたクライアントを返す関数。
    app: FastAPI テスト用のアプリ。
    email: str ログインする利用者のメール。
    戻り値: TestClient Cookieにセッションが入ったクライアント（利用者ごとに別のクライアント）。
    """

    test_client = TestClient(app)
    response = test_client.post("/auth/dev-login", json={"email": email})
    assert response.status_code == 200, response.text
    return test_client


@pytest.fixture
def worker(app) -> Iterator[TestClient]:
    """バイトとしてログインしたクライアントを返す。"""

    with login_client(app, WORKER) as test_client:
        yield test_client


@pytest.fixture
def other_worker(app) -> Iterator[TestClient]:
    """別のバイトとしてログインしたクライアントを返す。"""

    with login_client(app, OTHER_WORKER) as test_client:
        yield test_client


@pytest.fixture
def manager(app) -> Iterator[TestClient]:
    """店長・管理人としてログインしたクライアントを返す。"""

    with login_client(app, MANAGER) as test_client:
        yield test_client


def build_shift_body(slot_key: str, times: ShiftChange = LUNCH_TIMES) -> dict:
    """提出の入力を作る関数。
    slot_key: str 枠のキー。
    times: ShiftChange 開始・終了・備考。省略するとランチの標準的な時間（LUNCH_TIMES）。
    戻り値: dict 提出のリクエスト本文。
    """

    return {"slot_key": slot_key, "start_time": times.start_time, "end_time": times.end_time, "note": times.note}

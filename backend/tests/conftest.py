"""テスト共通の部品。

時刻は 2026-11-24(火) 10:00 日本時間に固定する。受付ルールが「今日」基準のため、固定しないと結果が日によって変わる。
前提の曜日: 2026-11-22 は日曜、2026-11-29 は日曜、2026-12-01 は火曜。
"""

from collections.abc import Iterator
from datetime import datetime
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from app.api.dependencies import get_now
from app.config import Settings
from app.domain.rules import JST
from app.domain.shift_inputs import ShiftChange
from app.main import create_app

FIXED_NOW = datetime(2026, 11, 24, 10, 0, tzinfo=JST)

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


def make_settings(tmp_path: Path) -> Settings:
    """テスト用の設定を作る関数。開発用ログインと開発用データを有効にし、DBは一時ファイルにする。
    tmp_path: Path テストごとの一時ディレクトリ。
    戻り値: Settings テスト用の設定。
    """

    return Settings(
        db_path=str(tmp_path / "test.db"),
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
def settings(tmp_path: Path) -> Settings:
    """テスト用の設定を返す。"""

    return make_settings(tmp_path)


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

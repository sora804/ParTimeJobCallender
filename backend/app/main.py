"""FastAPIアプリの組み立て（各層をつなぐ場所）。

起動: `uv run uvicorn app.main:app`
フロント(Next.js)は `/api/*` をこのアプリへ転送する想定（docs-JA/API境界の案.md の案B）。
そのため、このアプリのパスには `/api` を付けず、外部に直接公開しない（localhostだけで待ち受ける）。
層の構成と、データの流れは backend/README.md の「アーキテクチャ」を参照。
"""

from fastapi import FastAPI

from app.api.error_handlers import register_error_handlers
from app.api.routers import admin, auth, shifts
from app.config import Settings, load_settings
from app.domain.rules import MANAGER_ROLE
from app.domain.user_inputs import SeedUser
from app.infrastructure.database import connect, init_db
from app.infrastructure.google_id_token import GoogleVerifier, verify_google_id_token
from app.services import user_service

# 開発用に登録する利用者。フロントの開発用ログイン（frontend/app/login/page.tsx）と同じ顔ぶれ。
DEV_SEED_USERS = [
    SeedUser("tanaka.taro@gmail.com", "田中 太郎", "worker"),
    SeedUser("tencho.hanako@gmail.com", "店長 花子", "manager"),
    SeedUser("sato.jiro@gmail.com", "佐藤 次郎", "worker"),
    SeedUser("suzuki.misaki@gmail.com", "鈴木 美咲", "worker"),
    SeedUser("takahashi.ken@gmail.com", "高橋 健", "worker"),
    SeedUser("ito.sakura@gmail.com", "伊藤 さくら", "worker"),
]


def seed_initial_users(settings: Settings) -> None:
    """起動時に、最初の利用者を登録する関数。すでにいる人は変更しない。
    settings: Settings 設定（最初の管理者のメール、開発用データの有無）。
    """

    # ブロック: 登録する利用者の一覧を作る
    users_to_seed: list[SeedUser] = []
    if settings.seed_dev_data:
        users_to_seed.extend(DEV_SEED_USERS)
    if settings.initial_admin_email:
        users_to_seed.append(SeedUser(settings.initial_admin_email, "管理人", MANAGER_ROLE))

    # ブロック: まだいない人だけ追加する
    connection = connect(settings.database_url)
    try:
        user_service.seed_users(connection, users_to_seed)
    finally:
        connection.close()


def create_app(
    settings: Settings | None = None,
    google_verifier: GoogleVerifier | None = None,
) -> FastAPI:
    """アプリを組み立てる関数。テストでは設定を差し替えて呼ぶ。
    settings: Settings | None 設定。省略すると環境変数から読む。
    google_verifier: GoogleVerifier | None IDトークンの検証関数。省略すると本物のGoogle検証を使う。
    戻り値: FastAPI 組み立てたアプリ。
    """

    # ブロック: 設定を決めてDBを用意する
    settings = settings or load_settings()
    init_db(settings.database_url)
    seed_initial_users(settings)

    app = FastAPI(title="シフト管理API")
    app.state.settings = settings
    app.state.google_verifier = google_verifier or verify_google_id_token

    # ブロック: ルーターとエラーの返し方を登録する
    app.include_router(auth.router)
    app.include_router(shifts.router)
    app.include_router(admin.router)
    register_error_handlers(app)
    return app


def __getattr__(name: str) -> FastAPI:
    """uvicorn から使うアプリの実体は、最初にアクセスされたときに作る。
    なぜ遅延: importしただけでDBへ接続するのを避け、テストが設定を差し替えやすくするため。
    """

    if name == "app":
        application = create_app()
        globals()["app"] = application
        return application
    raise AttributeError(name)

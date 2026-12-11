"""設定。環境変数から読む。

なぜ環境変数: クライアントIDやSMTPのパスワードなどの秘密情報を、コードやGitに含めないため
（docs-JA/backend/技術スタック.md の「環境変数・秘密情報」）。
"""

import os
from dataclasses import dataclass

# 既定の接続先。ユーザー名とパスワードは秘密情報なので書かず、必要なら環境変数で指定する。
DEFAULT_DATABASE_URL = "postgresql://localhost:5432/shift"
# セッションの既定の有効期間（日）。LINEから開くたびの再ログインを避けるため、数日〜数週間の目安（backend/README.md）。
DEFAULT_SESSION_TTL_DAYS = 14
# 環境変数で「真」とみなす書き方。
TRUTHY_ENV_VALUES = {"1", "true", "yes", "on"}


def _read_bool(name: str, default: bool) -> bool:
    """環境変数の真偽値を読む関数。
    name: str 環境変数の名前。
    default: bool 未設定のときの値。
    戻り値: bool "1" "true" "yes" "on"（大文字小文字は区別しない）ならTrue。
    """

    raw_value = os.environ.get(name)
    if raw_value is None:
        return default
    return raw_value.strip().lower() in TRUTHY_ENV_VALUES


@dataclass(frozen=True)
class Settings:
    """アプリの設定。テストでは直接作って差し替える。"""

    # PostgreSQLの接続先（パスワードを含むため、ログに出さない）。
    database_url: str = DEFAULT_DATABASE_URL
    # セッションの有効期間（日）。
    session_ttl_days: int = DEFAULT_SESSION_TTL_DAYS
    # Cookieに Secure を付けるか。本番はHTTPSなので True。
    cookie_secure: bool = True
    # 開発用ログイン（Googleなしでメールだけでログイン）を有効にするか。本番では必ず False。
    dev_login_enabled: bool = False
    # 開発用の利用者を最初に登録するか。
    seed_dev_data: bool = False
    # Google Cloudのクライアント ID。空ならGoogleログインは使えない。
    google_client_id: str = ""
    # 最初の管理者のメール。許可リストが空でも、最初の1人を登録できるようにする。
    initial_admin_email: str = ""


def load_settings() -> Settings:
    """環境変数から設定を作る関数。
    戻り値: Settings 環境変数（SHIFT_ で始まる名前）を反映した設定。
    """

    return Settings(
        database_url=os.environ.get("SHIFT_DATABASE_URL", DEFAULT_DATABASE_URL),
        session_ttl_days=int(os.environ.get("SHIFT_SESSION_TTL_DAYS", str(DEFAULT_SESSION_TTL_DAYS))),
        cookie_secure=_read_bool("SHIFT_COOKIE_SECURE", True),
        dev_login_enabled=_read_bool("SHIFT_DEV_LOGIN", False),
        seed_dev_data=_read_bool("SHIFT_SEED_DEV_DATA", False),
        google_client_id=os.environ.get("SHIFT_GOOGLE_CLIENT_ID", ""),
        initial_admin_email=os.environ.get("SHIFT_INITIAL_ADMIN_EMAIL", "").strip().lower(),
    )

"""【API層】認証のエンドポイント（ログイン・ログアウト・自分の情報）。

HTTPの入出力（リクエスト本文の受け取り、Cookieの設定）だけを行い、業務の判断は auth_service に任せる。
"""

from datetime import datetime
from typing import Any

from fastapi import APIRouter, Depends, Request, Response

from app.api.dependencies import SESSION_COOKIE_NAME, current_user, get_connection, get_now, get_settings
from app.api.schemas import DevLoginIn, GoogleLoginIn, UserOut
from app.config import Settings
from app.infrastructure.database import Connection
from app.services import auth_service

router = APIRouter(prefix="/auth", tags=["auth"])


def _set_session_cookie(response: Response, token: str, settings: Settings) -> None:
    """セッションのCookieを設定する関数。
    なぜ HttpOnly / SameSite=Lax / Secure: JavaScriptからの盗み取り、他サイトからの送信、平文通信での漏えいを防ぐため。
    response: Response 返すレスポンス。
    token: str セッションのトークン。
    settings: Settings アプリの設定（有効期間とSecureの有無）。
    """

    response.set_cookie(
        SESSION_COOKIE_NAME,
        token,
        max_age=settings.session_ttl_days * 24 * 60 * 60,
        httponly=True,
        secure=settings.cookie_secure,
        samesite="lax",
        path="/",
    )


@router.post("/dev-login", response_model=UserOut)
def dev_login(
    body: DevLoginIn,
    response: Response,
    connection: Connection = Depends(get_connection),
    now: datetime = Depends(get_now),
    settings: Settings = Depends(get_settings),
) -> dict[str, Any]:
    """開発用ログイン。許可リストにいるメールだけでログインする（Googleなし）。
    \f
    body: DevLoginIn ログインするメール。
    戻り値: UserOut ログインした利用者。
    """

    user, token = auth_service.login_with_dev_email(
        connection, settings.dev_login_enabled, body.email, now, settings.session_ttl_days
    )
    _set_session_cookie(response, token, settings)
    return user


@router.post("/google", response_model=UserOut)
def google_login(
    body: GoogleLoginIn,
    request: Request,
    response: Response,
    connection: Connection = Depends(get_connection),
    now: datetime = Depends(get_now),
    settings: Settings = Depends(get_settings),
) -> dict[str, Any]:
    """Googleログイン。フロントが受け取ったIDトークンを検証し、許可リストを確認してセッションを発行する。
    \f
    body: GoogleLoginIn フロントから送られたIDトークン。
    request: Request 今のリクエスト（検証関数を取り出すため）。
    戻り値: UserOut ログインした利用者。失敗はすべて同じ応答（403）。
    """

    user, token = auth_service.login_with_google(
        connection,
        request.app.state.google_verifier,
        settings.google_client_id,
        body.id_token,
        now,
        settings.session_ttl_days,
    )
    _set_session_cookie(response, token, settings)
    return user


@router.post("/logout", status_code=204)
def logout(
    request: Request,
    response: Response,
    connection: Connection = Depends(get_connection),
) -> None:
    """ログアウト。サーバー側のセッションを消し、Cookieも消す。
    \f
    戻り値: なし（204）。
    """

    auth_service.logout(connection, request.cookies.get(SESSION_COOKIE_NAME))
    response.delete_cookie(SESSION_COOKIE_NAME, path="/")


@router.get("/me", response_model=UserOut)
def me(user: dict[str, Any] = Depends(current_user)) -> dict[str, Any]:
    """ログイン中の自分の情報を返す。画面を開いたときのログイン確認に使う。
    \f
    user: dict ログイン中の利用者。
    戻り値: UserOut 自分の情報（ロールを含む）。
    """

    return user

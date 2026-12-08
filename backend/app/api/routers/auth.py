"""【API層】認証のエンドポイント（ログイン・ログアウト・自分の情報）。

HTTPの入出力（リクエスト本文の受け取り、Cookieの設定）だけを行い、業務の判断は auth_service に任せる。
"""

from http import HTTPStatus
from typing import Any

from fastapi import APIRouter, Depends, Request, Response

from app.api.dependencies import SESSION_COOKIE_NAME, LoginRequest, get_connection, get_current_user, get_login_request
from app.api.schemas import DevLoginIn, GoogleLoginIn, UserOut
from app.infrastructure.database import Connection
from app.services import auth_service

router = APIRouter(prefix="/auth", tags=["auth"])

# 1日の秒数。Cookieの有効期間は秒で指定するため、日数から直すのに使う。
SECONDS_PER_DAY = 24 * 60 * 60


def _set_session_cookie(response: Response, token: str, login: LoginRequest) -> None:
    """セッションのCookieを設定する関数。
    なぜ HttpOnly / SameSite=Lax / Secure: JavaScriptからの盗み取り、他サイトからの送信、平文通信での漏えいを防ぐため。
    response: Response 返すレスポンス。
    token: str セッションのトークン。
    login: LoginRequest セッションの有効期間と、Secureを付けるか。
    """

    response.set_cookie(
        SESSION_COOKIE_NAME,
        token,
        max_age=login.policy.session_ttl_days * SECONDS_PER_DAY,
        httponly=True,
        secure=login.cookie_secure,
        samesite="lax",
        path="/",
    )


@router.post("/dev-login", response_model=UserOut)
def log_in_with_dev_email(
    body: DevLoginIn, response: Response, login: LoginRequest = Depends(get_login_request)
) -> dict[str, Any]:
    """開発用ログイン。許可リストにいるメールだけでログインする（Googleなし）。
    \f
    body: DevLoginIn ログインするメール。
    戻り値: UserOut ログインした利用者。
    """

    user, token = auth_service.login_with_dev_email(login.context, login.policy, body.email)
    _set_session_cookie(response, token, login)
    return user


@router.post("/google", response_model=UserOut)
def log_in_with_google(
    body: GoogleLoginIn, response: Response, login: LoginRequest = Depends(get_login_request)
) -> dict[str, Any]:
    """Googleログイン。フロントが受け取ったIDトークンを検証し、許可リストを確認してセッションを発行する。
    \f
    body: GoogleLoginIn フロントから送られたIDトークン。
    戻り値: UserOut ログインした利用者。失敗はすべて同じ応答（403）。
    """

    user, token = auth_service.login_with_google(login.context, login.policy, body.id_token)
    _set_session_cookie(response, token, login)
    return user


@router.post("/logout", status_code=HTTPStatus.NO_CONTENT)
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
def get_my_user(user: dict[str, Any] = Depends(get_current_user)) -> dict[str, Any]:
    """ログイン中の自分の情報を返す。画面を開いたときのログイン確認に使う。
    \f
    user: dict ログイン中の利用者。
    戻り値: UserOut 自分の情報（ロールを含む）。
    """

    return user

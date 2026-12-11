"""【API層】FastAPIの依存（各エンドポイントが受け取る部品）。

HTTPの世界（Cookie、リクエスト）と、サービス層をつなぐ。ここから先（サービス）はHTTPを知らない。
"""

from collections.abc import Iterator
from dataclasses import dataclass
from datetime import datetime
from typing import Any

from fastapi import Depends, Request

from app.config import Settings
from app.domain.rules import get_now_jst
from app.infrastructure.database import Connection, connect
from app.services import auth_service
from app.services.request_context import RequestContext

SESSION_COOKIE_NAME = "session"


def get_settings(request: Request) -> Settings:
    """設定を取り出す関数。
    request: Request 今のリクエスト。
    戻り値: Settings アプリの設定。
    """

    return request.app.state.settings


def get_connection(request: Request) -> Iterator[Connection]:
    """リクエストごとのDB接続を用意し、終わったら閉じる関数。
    request: Request 今のリクエスト。
    戻り値: Iterator[Connection] 使い終わると閉じられる接続。
    """

    connection = connect(request.app.state.settings.database_url)
    try:
        yield connection
    finally:
        connection.close()


def get_now() -> datetime:
    """現在時刻（日本時間）を返す関数。テストでは固定の時刻に差し替える。
    戻り値: datetime 現在時刻。
    """

    return get_now_jst()


def get_request_context(
    connection: Connection = Depends(get_connection), now: datetime = Depends(get_now)
) -> RequestContext:
    """DB接続と現在時刻を、業務処理に渡す1つの値にまとめる関数。
    connection: Connection DB接続。
    now: datetime 現在時刻。
    戻り値: RequestContext DB接続と現在時刻。
    """

    return RequestContext(connection=connection, now=now)


def get_current_user(request: Request, context: RequestContext = Depends(get_request_context)) -> dict[str, Any]:
    """Cookieのセッションから、ログイン中の利用者を取り出す関数。全APIで使う。
    request: Request 今のリクエスト（Cookieを読む）。
    context: RequestContext DB接続と現在時刻。
    戻り値: dict ログイン中の利用者。未ログイン・期限切れ・無効化済みなら DomainError。
    """

    return auth_service.authenticate_session(context, request.cookies.get(SESSION_COOKIE_NAME))


@dataclass(frozen=True)
class AuthenticatedRequest:
    """ログイン中の利用者からのリクエスト。業務処理に渡す値と、操作する本人。

    なぜまとめる: 本人の操作のAPIは、どれもこの2つを使うため。エンドポイントの引数を減らす。
    context: RequestContext DB接続と現在時刻。
    user: dict[str, Any] ログイン中の利用者。
    """

    context: RequestContext
    user: dict[str, Any]


def get_authenticated_request(
    context: RequestContext = Depends(get_request_context), user: dict[str, Any] = Depends(get_current_user)
) -> AuthenticatedRequest:
    """ログイン中の利用者からのリクエストを作る関数。
    context: RequestContext DB接続と現在時刻。
    user: dict[str, Any] ログイン中の利用者。
    戻り値: AuthenticatedRequest 業務処理に渡す値と、操作する本人。
    """

    return AuthenticatedRequest(context=context, user=user)


@dataclass(frozen=True)
class LoginRequest:
    """ログインのリクエストを処理するのに使う値。

    なぜまとめる: ログインのAPIは、どれも業務処理に渡す値・ログインの設定・Cookieの設定を使うため。
    context: RequestContext DB接続と現在時刻。
    policy: LoginPolicy セッションの有効期間・開発用ログインの可否・Googleの検証設定。
    cookie_secure: bool Cookieに Secure を付けるか。
    """

    context: RequestContext
    policy: auth_service.LoginPolicy
    cookie_secure: bool


def get_login_request(request: Request, context: RequestContext = Depends(get_request_context)) -> LoginRequest:
    """アプリの設定から、ログインのリクエストを処理するのに使う値を作る関数。
    request: Request 今のリクエスト（設定と検証関数を取り出す）。
    context: RequestContext DB接続と現在時刻。
    戻り値: LoginRequest 業務処理に渡す値・ログインの設定・Cookieの設定。
    """

    # ブロック: アプリに登録された設定と検証関数から、ログインの設定を作る
    settings = get_settings(request)
    google_client = auth_service.GoogleClient(request.app.state.google_verifier, settings.google_client_id)
    policy = auth_service.LoginPolicy(settings.session_ttl_days, settings.dev_login_enabled, google_client)
    return LoginRequest(context=context, policy=policy, cookie_secure=settings.cookie_secure)


def require_manager(user: dict[str, Any] = Depends(get_current_user)) -> dict[str, Any]:
    """店長・管理人だけを通す関数。管理系API（/admin/*）で使う。
    user: dict ログイン中の利用者。
    戻り値: dict 店長・管理人の利用者。それ以外は DomainError(403)。
    """

    return auth_service.ensure_manager(user)

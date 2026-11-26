"""【API層】FastAPIの依存（各エンドポイントが受け取る部品）。

HTTPの世界（Cookie、リクエスト）と、サービス層をつなぐ。ここから先（サービス）はHTTPを知らない。
"""

from collections.abc import Iterator
from datetime import datetime
from typing import Any

from fastapi import Depends, Request

from app.config import Settings
from app.domain.rules import now_jst
from app.infrastructure.database import Connection, connect
from app.services import auth_service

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
    戻り値: Iterator[Connection]　db接続のinfo
    使い終わると閉じられる接続。
    """

    connection = connect(request.app.state.settings.db_path)
    try:
        yield connection
    finally:
        connection.close()


def get_now() -> datetime:
    """現在時刻（日本時間）を返す関数。テストでは固定の時刻に差し替える。
    戻り値: datetime 現在時刻。
    """

    return now_jst()


def current_user(
    request: Request,
    connection: Connection = Depends(get_connection),
    now: datetime = Depends(get_now),
) -> dict[str, Any]:
    """Cookieのセッションから、ログイン中の利用者を取り出す関数。全APIで使う。
    request: Request 今のリクエスト（Cookieを読む）。
    connection: Connection DB接続。
    now: datetime 現在時刻。
    戻り値: dict ログイン中の利用者。未ログイン・期限切れ・無効化済みなら DomainError。
    """

    return auth_service.authenticate_session(connection, request.cookies.get(SESSION_COOKIE_NAME), now)


def require_manager(user: dict[str, Any] = Depends(current_user)) -> dict[str, Any]:
    """店長・管理人だけを通す関数。管理系API（/admin/*）で使う。
    user: dict ログイン中の利用者。
    戻り値: dict 店長・管理人の利用者。それ以外は DomainError(403)。
    """

    return auth_service.ensure_manager(user)

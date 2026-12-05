"""【サービス層】営業しない日の業務処理。日曜は常に休みなので、設定は不要。"""

from datetime import date
from http import HTTPStatus
from typing import Any

from app.domain.errors import DomainError
from app.infrastructure.database import Connection
from app.repositories import closed_days as closed_day_repository


def list_closed_days(connection: Connection) -> list[dict[str, Any]]:
    """営業しない日を日付順に一覧する関数。
    connection: Connection DB接続。
    戻り値: list[dict] date と reason を持つ辞書の一覧。
    """

    return closed_day_repository.list_closed_days(connection)


def add_closed_day(connection: Connection, closed_date: date, reason: str) -> dict[str, Any]:
    """営業しない日を追加する関数。同じ日は重複して登録できない。
    connection: Connection DB接続。
    closed_date: date 営業しない日。
    reason: str 理由（祝日、臨時休業など）。
    戻り値: dict 追加した日と理由。登録済みなら DomainError(409)。
    """

    date_key = closed_date.isoformat()
    if any(day["date"] == date_key for day in closed_day_repository.list_closed_days(connection)):
        raise DomainError(HTTPStatus.CONFLICT, "closed_day_exists", "すでに設定されています")
    closed_day_repository.insert_closed_day(connection, date_key, reason)
    return {"date": closed_date, "reason": reason}


def remove_closed_day(connection: Connection, closed_date: str) -> None:
    """営業しない日を削除する関数。
    connection: Connection DB接続。
    closed_date: str "YYYY-MM-DD"。
    戻り値: なし。設定されていなければ DomainError(404)。
    """

    if not closed_day_repository.delete_closed_day(connection, closed_date):
        raise DomainError(HTTPStatus.NOT_FOUND, "closed_day_not_found", "設定されていません")

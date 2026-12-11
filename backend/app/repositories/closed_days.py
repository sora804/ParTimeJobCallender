"""営業しない日のテーブルの読み書き。業務ルールは判定しない。"""

from app.infrastructure.database import Connection
from app.repositories.base import Row, convert_to_dicts


def list_closed_days(connection: Connection) -> list[Row]:
    """営業しない日を日付順に取得する関数。
    connection: Connection DB接続。
    戻り値: list[dict] date と reason を持つ辞書の一覧。
    """

    rows = connection.execute("SELECT date, reason FROM closed_days ORDER BY date").fetchall()
    return convert_to_dicts(rows)


def insert_closed_day(connection: Connection, closed_date: str, reason: str) -> None:
    """営業しない日を追加する関数。すでにあれば psycopg.errors.UniqueViolation。
    connection: Connection DB接続。
    closed_date: str "YYYY-MM-DD"。
    reason: str 理由。
    """

    connection.execute("INSERT INTO closed_days (date, reason) VALUES (%s, %s)", (closed_date, reason))


def delete_closed_day(connection: Connection, closed_date: str) -> bool:
    """営業しない日を削除する関数。
    connection: Connection DB接続。
    closed_date: str "YYYY-MM-DD"。
    戻り値: bool 削除したらTrue、無ければFalse。
    """

    cursor = connection.execute("DELETE FROM closed_days WHERE date = %s", (closed_date,))
    return cursor.rowcount > 0

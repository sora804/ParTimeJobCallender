"""営業しない日のテーブルの読み書き。業務ルールは判定しない。"""

from app.infrastructure.database import Connection
from app.repositories.base import Row


# 営業しない日を日付順に取得する関数。
# connection: Connection DB接続。
# 戻り値: list[dict] date と reason を持つ辞書の一覧。
def list_closed_days(connection: Connection) -> list[Row]:
    rows = connection.execute("SELECT date, reason FROM closed_days ORDER BY date").fetchall()
    return [dict(row) for row in rows]


# 営業しない日を追加する関数。すでにあれば sqlite3.IntegrityError。
# connection: Connection DB接続。
# closed_date: str "YYYY-MM-DD"。
# reason: str 理由。
def insert_closed_day(connection: Connection, closed_date: str, reason: str) -> None:
    connection.execute("INSERT INTO closed_days (date, reason) VALUES (?, ?)", (closed_date, reason))


# 営業しない日を削除する関数。
# connection: Connection DB接続。
# closed_date: str "YYYY-MM-DD"。
# 戻り値: bool 削除したらTrue、無ければFalse。
def delete_closed_day(connection: Connection, closed_date: str) -> bool:
    cursor = connection.execute("DELETE FROM closed_days WHERE date = ?", (closed_date,))
    return cursor.rowcount > 0

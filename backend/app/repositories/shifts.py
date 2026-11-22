"""シフトのテーブルの読み書き。業務ルールは判定しない。"""

from app.infrastructure.database import Connection
from app.repositories.base import Row, to_dict

_SHIFT_COLUMNS = """
    shifts.id, shifts.user_email, users.name AS user_name, shifts.slot_key,
    shifts.start_time, shifts.end_time, shifts.note, shifts.submitted_at_ms
"""


# シフトを1件取得する関数。
# connection: Connection DB接続。
# shift_id: int シフトのID。
# 戻り値: dict | None シフト（利用者名つき）。無ければ None。
def get_shift(connection: Connection, shift_id: int) -> Row | None:
    row = connection.execute(
        f"SELECT {_SHIFT_COLUMNS} FROM shifts JOIN users ON users.email = shifts.user_email WHERE shifts.id = ?",
        (shift_id,),
    ).fetchone()
    return to_dict(row)


# 利用者のシフトを枠の順に取得する関数。
# connection: Connection DB接続。
# email: str 利用者のメール。
# 戻り値: list[dict] その人のシフト一覧。
def list_shifts_by_user(connection: Connection, email: str) -> list[Row]:
    rows = connection.execute(
        f"""
        SELECT {_SHIFT_COLUMNS} FROM shifts JOIN users ON users.email = shifts.user_email
        WHERE shifts.user_email = ? ORDER BY shifts.slot_key
        """,
        (email,),
    ).fetchall()
    return [dict(row) for row in rows]


# 日付の範囲に含まれるシフトを取得する関数。
# なぜ文字列比較で足りる: 枠のキーは "YYYY-MM-DD-..." で始まり、辞書順が日付順になるため。
# connection: Connection DB接続。
# start_date: str 範囲の開始日（含む）"YYYY-MM-DD"。
# end_date_exclusive: str 範囲の終了日（含まない）"YYYY-MM-DD"。
# 戻り値: list[dict] 範囲内のシフト（押下時刻の順）。
def list_shifts_in_range(connection: Connection, start_date: str, end_date_exclusive: str) -> list[Row]:
    rows = connection.execute(
        f"""
        SELECT {_SHIFT_COLUMNS} FROM shifts JOIN users ON users.email = shifts.user_email
        WHERE shifts.slot_key >= ? AND shifts.slot_key < ?
        ORDER BY shifts.slot_key, shifts.submitted_at_ms, shifts.id
        """,
        (start_date, end_date_exclusive),
    ).fetchall()
    return [dict(row) for row in rows]


# 全シフトを枠の順に取得する関数（管理画面の一覧用）。
# connection: Connection DB接続。
# 戻り値: list[dict] 全シフト。
def list_all_shifts(connection: Connection) -> list[Row]:
    rows = connection.execute(
        f"""
        SELECT {_SHIFT_COLUMNS} FROM shifts JOIN users ON users.email = shifts.user_email
        ORDER BY shifts.slot_key, shifts.submitted_at_ms, shifts.id
        """
    ).fetchall()
    return [dict(row) for row in rows]


# 枠の確定済み人数を数える関数。
# connection: Connection DB接続。
# slot_key: str 枠のキー。
# 戻り値: int 確定済み人数。
def count_shifts_in_slot(connection: Connection, slot_key: str) -> int:
    row = connection.execute("SELECT COUNT(*) AS total FROM shifts WHERE slot_key = ?", (slot_key,)).fetchone()
    return int(row["total"])


# 同じ利用者が同じ枠に提出済みか調べる関数。
# connection: Connection DB接続。
# email: str 利用者のメール。
# slot_key: str 枠のキー。
# 戻り値: bool 提出済みならTrue。
def has_shift(connection: Connection, email: str, slot_key: str) -> bool:
    row = connection.execute("SELECT 1 FROM shifts WHERE user_email = ? AND slot_key = ?", (email, slot_key)).fetchone()
    return row is not None


# シフトを追加する関数。
# connection: Connection DB接続。
# email: str 利用者のメール。
# slot_key: str 枠のキー。
# start_time: str 開始 "HH:MM"。
# end_time: str 終了 "HH:MM"。
# note: str 備考。
# submitted_at_ms: int 押下時刻（ミリ秒）。
# 戻り値: int 追加したシフトのID。
def insert_shift(
    connection: Connection,
    email: str,
    slot_key: str,
    start_time: str,
    end_time: str,
    note: str,
    submitted_at_ms: int,
) -> int:
    cursor = connection.execute(
        """
        INSERT INTO shifts (user_email, slot_key, start_time, end_time, note, submitted_at_ms)
        VALUES (?, ?, ?, ?, ?, ?)
        """,
        (email, slot_key, start_time, end_time, note, submitted_at_ms),
    )
    return int(cursor.lastrowid or 0)


# シフトの時間と備考を更新する関数。
# connection: Connection DB接続。
# shift_id: int シフトのID。
# start_time: str 開始 "HH:MM"。
# end_time: str 終了 "HH:MM"。
# note: str 備考。
def update_shift(connection: Connection, shift_id: int, start_time: str, end_time: str, note: str) -> None:
    connection.execute(
        "UPDATE shifts SET start_time = ?, end_time = ?, note = ? WHERE id = ?",
        (start_time, end_time, note, shift_id),
    )


# シフトを削除する関数。
# connection: Connection DB接続。
# shift_id: int シフトのID。
def delete_shift(connection: Connection, shift_id: int) -> None:
    connection.execute("DELETE FROM shifts WHERE id = ?", (shift_id,))

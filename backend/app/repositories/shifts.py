"""シフトのテーブルの読み書き。業務ルールは判定しない。"""

from app.domain.shift_inputs import ShiftChange, ShiftRequest
from app.infrastructure.database import Connection
from app.repositories.base import Row, convert_to_dict, convert_to_dicts

_SHIFT_WITH_USER_NAME_COLUMNS = """
    shifts.id, shifts.user_email, users.name AS user_name, shifts.slot_key,
    shifts.start_time, shifts.end_time, shifts.note, shifts.submitted_at_ms
"""


def get_shift(connection: Connection, shift_id: int) -> Row | None:
    """シフトを1件取得する関数。
    connection: Connection DB接続。
    shift_id: int シフトのID。
    戻り値: dict | None シフト（利用者名つき）。無ければ None。
    """

    row = connection.execute(
        f"SELECT {_SHIFT_WITH_USER_NAME_COLUMNS} FROM shifts JOIN users ON users.email = shifts.user_email WHERE shifts.id = %s",
        (shift_id,),
    ).fetchone()
    return convert_to_dict(row)


def list_shifts_by_user(connection: Connection, email: str) -> list[Row]:
    """利用者のシフトを枠の順に取得する関数。
    connection: Connection DB接続。
    email: str 利用者のメール。
    戻り値: list[dict] その人のシフト一覧。
    """

    rows = connection.execute(
        f"""
        SELECT {_SHIFT_WITH_USER_NAME_COLUMNS} FROM shifts JOIN users ON users.email = shifts.user_email
        WHERE shifts.user_email = %s ORDER BY shifts.slot_key
        """,
        (email,),
    ).fetchall()
    return convert_to_dicts(rows)


def list_shifts_in_range(connection: Connection, start_date: str, end_date_exclusive: str) -> list[Row]:
    """日付の範囲に含まれるシフトを取得する関数。
    なぜ文字列比較で足りる: 枠のキーは "YYYY-MM-DD-..." で始まり、辞書順が日付順になるため。
    connection: Connection DB接続。
    start_date: str 範囲の開始日（含む）"YYYY-MM-DD"。
    end_date_exclusive: str 範囲の終了日（含まない）"YYYY-MM-DD"。
    戻り値: list[dict] 範囲内のシフト（押下時刻の順）。
    """

    rows = connection.execute(
        f"""
        SELECT {_SHIFT_WITH_USER_NAME_COLUMNS} FROM shifts JOIN users ON users.email = shifts.user_email
        WHERE shifts.slot_key >= %s AND shifts.slot_key < %s
        ORDER BY shifts.slot_key, shifts.submitted_at_ms, shifts.id
        """,
        (start_date, end_date_exclusive),
    ).fetchall()
    return convert_to_dicts(rows)


def list_all_shifts(connection: Connection) -> list[Row]:
    """全シフトを枠の順に取得する関数（管理画面の一覧用）。
    connection: Connection DB接続。
    戻り値: list[dict] 全シフト。
    """

    rows = connection.execute(
        f"""
        SELECT {_SHIFT_WITH_USER_NAME_COLUMNS} FROM shifts JOIN users ON users.email = shifts.user_email
        ORDER BY shifts.slot_key, shifts.submitted_at_ms, shifts.id
        """
    ).fetchall()
    return convert_to_dicts(rows)


def count_shifts_in_slot(connection: Connection, slot_key: str) -> int:
    """枠の確定済み人数を数える関数。
    connection: Connection DB接続。
    slot_key: str 枠のキー。
    戻り値: int 確定済み人数。
    """

    row = connection.execute("SELECT COUNT(*) AS total FROM shifts WHERE slot_key = %s", (slot_key,)).fetchone()
    assert row is not None
    return int(row["total"])


def has_shift(connection: Connection, email: str, slot_key: str) -> bool:
    """同じ利用者が同じ枠に提出済みか調べる関数。
    connection: Connection DB接続。
    email: str 利用者のメール。
    slot_key: str 枠のキー。
    戻り値: bool 提出済みならTrue。
    """

    row = connection.execute(
        "SELECT 1 FROM shifts WHERE user_email = %s AND slot_key = %s", (email, slot_key)
    ).fetchone()
    return row is not None


def insert_shift(connection: Connection, request: ShiftRequest, submitted_at_ms: int) -> int:
    """シフトを追加する関数。
    connection: Connection DB接続。
    request: ShiftRequest 誰の・どの枠の・どの時間のシフトか。
    submitted_at_ms: int 押下時刻（ミリ秒）。
    戻り値: int 追加したシフトのID。
    """

    row = connection.execute(
        """
        INSERT INTO shifts (user_email, slot_key, start_time, end_time, note, submitted_at_ms)
        VALUES (%s, %s, %s, %s, %s, %s)
        RETURNING id
        """,
        (
            request.user_email,
            request.slot_key,
            request.times.start_time,
            request.times.end_time,
            request.times.note,
            submitted_at_ms,
        ),
    ).fetchone()
    assert row is not None
    return int(row["id"])


def update_shift(connection: Connection, shift_id: int, change: ShiftChange) -> None:
    """シフトの時間と備考を更新する関数。
    connection: Connection DB接続。
    shift_id: int シフトのID。
    change: ShiftChange 新しい開始・終了・備考。
    """

    connection.execute(
        "UPDATE shifts SET start_time = %s, end_time = %s, note = %s WHERE id = %s",
        (change.start_time, change.end_time, change.note, shift_id),
    )


def delete_shift(connection: Connection, shift_id: int) -> None:
    """シフトを削除する関数。
    connection: Connection DB接続。
    shift_id: int シフトのID。
    """

    connection.execute("DELETE FROM shifts WHERE id = %s", (shift_id,))

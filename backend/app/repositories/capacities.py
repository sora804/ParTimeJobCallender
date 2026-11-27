"""枠の上限人数（初期値からの変更分）のテーブルの読み書き。業務ルールは判定しない。"""

from collections.abc import Sequence

from app.infrastructure.database import Connection


def get_capacity_overrides(connection: Connection, slot_keys: Sequence[str]) -> dict[str, int]:
    """枠の上限人数の変更を取得する関数。変更が無い枠は含まれない（初期値は呼び出し側で補う）。
    なぜ Sequence: 読むだけなので、list[str] も list[SlotKey] も受け取れる型にするため（list は不変で渡せない）。
    connection: Connection DB接続。
    slot_keys: Sequence[str] 調べる枠のキー。
    戻り値: dict[str, int] 枠のキー → 上限人数。
    """

    # ブロック: 空ならSQLを投げずに返す（"IN ()" は構文エラーになるため）
    if not slot_keys:
        return {}

    # ブロック: キーの個数だけ "?" を並べて、変更がある枠だけを取得する
    placeholders = ",".join("?" for _ in slot_keys)
    rows = connection.execute(
        f"SELECT slot_key, capacity FROM slot_capacities WHERE slot_key IN ({placeholders})",
        slot_keys,
    ).fetchall()
    return {row["slot_key"]: row["capacity"] for row in rows}


def upsert_capacity(connection: Connection, slot_key: str, capacity: int) -> None:
    """枠の上限人数を保存する関数（あれば上書き）。
    connection: Connection DB接続。
    slot_key: str 枠のキー。
    capacity: int 上限人数。
    """

    connection.execute(
        """
        INSERT INTO slot_capacities (slot_key, capacity) VALUES (?, ?)
        ON CONFLICT(slot_key) DO UPDATE SET capacity = excluded.capacity
        """,
        (slot_key, capacity),
    )

"""【サービス層】シフトの提出・変更・取消の業務処理。

なぜAPI層と分ける: 「上限を超えて確定しない」「期限後は変更不可」という、このアプリでいちばん大事なルールを
1か所に集め、HTTPと切り離してテストしやすくするため。
"""

from datetime import datetime
from typing import Any

from app.domain.errors import DomainError
from app.domain.rules import (
    BLOCK_MESSAGES,
    REASON_AFTER_DEADLINE,
    REASON_FULL,
    SlotKey,
    get_block_reason,
    is_past_deadline,
    normalize_email,
)
from app.infrastructure.database import Connection, immediate_transaction
from app.repositories import shifts as shift_repository
from app.repositories import users as user_repository
from app.services import slot_service

# 満員で落ちた人に案内する、別の空き枠の最大件数。
ALTERNATIVE_SLOT_LIMIT = 3


def _validate_time_order(start_time: str, end_time: str) -> None:
    """開始・終了の時刻が正しい順か検証する関数。
    start_time: str 開始 "HH:MM"。
    end_time: str 終了 "HH:MM"。
    戻り値: なし。終了が開始以前なら DomainError(422)。
    """

    # "HH:MM" は0埋めされているため、文字列のまま比較できる
    if end_time <= start_time:
        raise DomainError(422, "invalid_time", "終了時刻は開始時刻より後にしてください")


def submit_shift(
    connection: Connection,
    now: datetime,
    user_email: str,
    slot_key: str,
    start_time: str,
    end_time: str,
    note: str,
    ignore_deadline: bool = False,
) -> dict[str, Any]:
    """シフトを提出して確定する関数。上限の確認から登録までを1つのトランザクションで行う。
    なぜ1つのトランザクション: 同時に押されても、上限人数を超えて確定させないため。
    BEGIN IMMEDIATE で書き込みロックを先に取るので、「数える→登録」の間に他のリクエストは割り込めない。
    connection: Connection DB接続。
    now: datetime 現在時刻（押下時刻として記録する）。
    user_email: str 提出する利用者。
    slot_key: str 枠のキー。
    start_time: str 開始 "HH:MM"。
    end_time: str 終了 "HH:MM"。
    note: str 備考。
    ignore_deadline: bool 管理者の手動追加で、提出期限後も許可するか。
    戻り値: dict 確定したシフト。拒否のときは DomainError。
    """

    _validate_time_order(start_time, end_time)

    with immediate_transaction(connection):
        # ブロック: 同じ枠への二重提出を拒否する
        if shift_repository.has_shift(connection, user_email, slot_key):
            raise DomainError(409, "already_submitted", "この枠はすでに提出済みです")

        # ブロック: 受付ルールと上限を判定する（管理者の手動追加は期限後でも通す）
        block_reason = get_block_reason(
            SlotKey(slot_key),
            now,
            slot_service.get_closed_dates(connection),
            shift_repository.count_shifts_in_slot(connection, slot_key),
            slot_service.get_max_capacity(connection, slot_key),
        )
        is_ignorable = ignore_deadline and block_reason == REASON_AFTER_DEADLINE
        if block_reason is not None and not is_ignorable:
            if block_reason == REASON_FULL:
                # 落ちた人には、埋まっていたことと別日を案内する（docs/backend: 競合制御）
                raise DomainError(
                    409,
                    "slot_full",
                    BLOCK_MESSAGES[REASON_FULL],
                    {"alternatives": slot_service.find_open_slot_keys(connection, now, ALTERNATIVE_SLOT_LIMIT)},
                )
            raise DomainError(409, "slot_blocked", BLOCK_MESSAGES[block_reason], {"reason": block_reason})

        # ブロック: 確定して登録する（押下時刻はサーバー時刻のミリ秒）
        shift_id = shift_repository.insert_shift(
            connection, user_email, slot_key, start_time, end_time, note, int(now.timestamp() * 1000)
        )

    shift = shift_repository.get_shift(connection, shift_id)
    assert shift is not None
    return shift


def add_shift_as_admin(
    connection: Connection,
    now: datetime,
    user_email: str,
    slot_key: str,
    start_time: str,
    end_time: str,
    note: str,
) -> dict[str, Any]:
    """管理者として、誰かのシフトを手動で追加する関数。提出期限後でも追加できるが、満員・営業しない日・日曜は拒否する。
    connection: Connection DB接続。
    now: datetime 現在時刻。
    user_email: str 追加する対象の利用者のメール（大文字小文字は区別しない）。
    slot_key: str 枠のキー。
    start_time: str 開始 "HH:MM"。
    end_time: str 終了 "HH:MM"。
    note: str 備考。
    戻り値: dict 追加したシフト。許可リストにいない人なら DomainError(404)。
    """

    # ブロック: 対象の利用者が許可リストにいる有効な人か確認する
    normalized_email = normalize_email(user_email)
    user = user_repository.get_user(connection, normalized_email)
    if user is None or not user["active"]:
        raise DomainError(404, "user_not_found", "利用者が見つかりません")

    # ブロック: 提出と同じ検証で登録する（期限後だけ許可する）
    return submit_shift(connection, now, normalized_email, slot_key, start_time, end_time, note, ignore_deadline=True)


def _get_editable_shift(connection: Connection, now: datetime, shift_id: int, user_email: str | None) -> dict[str, Any]:
    """変更・取消の対象のシフトを取得し、本人か・期限前かを確認する関数。
    connection: Connection DB接続。
    now: datetime 現在時刻。
    shift_id: int シフトのID。
    user_email: str | None 操作する利用者。管理者として操作するときは None（本人確認と期限確認を省く）。
    戻り値: dict 対象のシフト。
    """

    # ブロック: 存在と持ち主を確認する（他人のシフトは「無い」と同じ応答にして、存在を教えない）
    shift = shift_repository.get_shift(connection, shift_id)
    if shift is None or (user_email is not None and shift["user_email"] != user_email):
        raise DomainError(404, "shift_not_found", "シフトが見つかりません")

    # ブロック: 本人の操作は、提出期限前だけ許可する
    if user_email is not None and is_past_deadline(shift["slot_key"], now):
        raise DomainError(409, "deadline_passed", "提出期限を過ぎているため変更できません")
    return shift


def update_own_shift(
    connection: Connection,
    now: datetime,
    shift_id: int,
    user_email: str,
    start_time: str,
    end_time: str,
    note: str,
) -> dict[str, Any]:
    """自分のシフトの時間・備考を変更する関数。
    connection: Connection DB接続。
    now: datetime 現在時刻。
    shift_id: int シフトのID。
    user_email: str 操作する本人のメール。
    start_time: str 新しい開始 "HH:MM"。
    end_time: str 新しい終了 "HH:MM"。
    note: str 新しい備考。
    戻り値: dict 変更後のシフト。
    """

    _validate_time_order(start_time, end_time)
    with immediate_transaction(connection):
        _get_editable_shift(connection, now, shift_id, user_email)
        shift_repository.update_shift(connection, shift_id, start_time, end_time, note)

    shift = shift_repository.get_shift(connection, shift_id)
    assert shift is not None
    return shift


def cancel_own_shift(connection: Connection, now: datetime, shift_id: int, user_email: str) -> None:
    """自分のシフトをキャンセルする関数。
    connection: Connection DB接続。
    now: datetime 現在時刻。
    shift_id: int シフトのID。
    user_email: str 操作する本人のメール。
    戻り値: なし。
    """

    with immediate_transaction(connection):
        _get_editable_shift(connection, now, shift_id, user_email)
        shift_repository.delete_shift(connection, shift_id)


def cancel_shift_as_admin(connection: Connection, now: datetime, shift_id: int) -> None:
    """管理者として、確定済みのシフトを取り消す関数。期限後でも取り消せる。
    connection: Connection DB接続。
    now: datetime 現在時刻。
    shift_id: int シフトのID。
    戻り値: なし。
    """

    with immediate_transaction(connection):
        _get_editable_shift(connection, now, shift_id, None)
        shift_repository.delete_shift(connection, shift_id)


def list_my_shifts(connection: Connection, user_email: str) -> list[dict[str, Any]]:
    """自分の確定済みシフトの一覧を返す関数。
    connection: Connection DB接続。
    user_email: str 利用者のメール。
    戻り値: list[dict] 枠の順のシフト。
    """

    return shift_repository.list_shifts_by_user(connection, user_email)


def list_all_shifts(connection: Connection) -> list[dict[str, Any]]:
    """全員の確定済みシフトの一覧を返す関数（管理画面用）。
    connection: Connection DB接続。
    戻り値: list[dict] 枠の順のシフト。
    """

    return shift_repository.list_all_shifts(connection)

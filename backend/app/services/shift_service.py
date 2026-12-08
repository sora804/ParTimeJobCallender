"""【サービス層】シフトの提出・変更・取消の業務処理。

なぜAPI層と分ける: 「上限を超えて確定しない」「期限後は変更不可」という、このアプリでいちばん大事なルールを
1か所に集め、HTTPと切り離してテストしやすくするため。
"""

from http import HTTPStatus
from typing import Any

from app.domain.errors import DomainError
from app.domain.rules import (
    BLOCK_REASON_AFTER_DEADLINE,
    BLOCK_REASON_FULL,
    BLOCK_REASON_MESSAGES,
    SlotKey,
    get_block_reason,
    is_past_deadline,
    normalize_email,
)
from app.domain.shift_inputs import OwnedShift, ShiftChange, ShiftRequest
from app.infrastructure.database import Connection, immediate_transaction
from app.repositories import shifts as shift_repository
from app.services import slot_service, user_service
from app.services.request_context import RequestContext

# 満員で落ちた人に案内する、別の空き枠の最大件数。
ALTERNATIVE_SLOT_LIMIT = 3
# 秒をミリ秒に直す倍率。押下時刻をミリ秒で記録するため（同時押下の順番を見分けるため）。
MILLISECONDS_PER_SECOND = 1000


def _validate_time_order(start_time: str, end_time: str) -> None:
    """開始・終了の時刻が正しい順か検証する関数。
    start_time: str 開始 "HH:MM"。
    end_time: str 終了 "HH:MM"。
    戻り値: なし。終了が開始以前なら DomainError(422)。
    """

    # "HH:MM" は0埋めされているため、文字列のまま比較できる
    if end_time <= start_time:
        raise DomainError(HTTPStatus.UNPROCESSABLE_ENTITY, "invalid_time", "終了時刻は開始時刻より後にしてください")


def _get_saved_shift(connection: Connection, shift_id: int) -> dict[str, Any]:
    """登録・変更した直後のシフトを取り直す関数。
    なぜ取り直す: 利用者名など、DBで結合して得る項目も含めて返すため。
    connection: Connection DB接続。
    shift_id: int 登録・変更したシフトのID。
    戻り値: dict 利用者名つきのシフト。
    """

    shift = shift_repository.get_shift(connection, shift_id)
    assert shift is not None
    return shift


def _raise_if_slot_blocked(context: RequestContext, slot_key: str, ignore_deadline: bool) -> None:
    """枠が提出できない状態なら、理由に合った DomainError を投げる関数。
    context: RequestContext DB接続と現在時刻。
    slot_key: str 枠のキー。
    ignore_deadline: bool 提出期限後も許可するか（管理者の手動追加のとき True）。
    戻り値: なし。提出できるなら何もしない。
    """

    # ブロック: 受付ルールと上限を判定する
    block_reason = get_block_reason(
        SlotKey(slot_key),
        slot_service.get_submit_condition(context),
        slot_service.get_slot_occupancy(context.connection, slot_key),
    )

    # ブロック: 押せる場合と、期限後を許可する場合は通す
    if block_reason is None:
        return
    if ignore_deadline and block_reason == BLOCK_REASON_AFTER_DEADLINE:
        return

    # ブロック: 満員なら、埋まっていたことと別日を案内する（docs-JA/backend: 競合制御）
    if block_reason == BLOCK_REASON_FULL:
        alternatives = slot_service.find_open_slot_keys(context, ALTERNATIVE_SLOT_LIMIT)
        error = DomainError(HTTPStatus.CONFLICT, "slot_full", BLOCK_REASON_MESSAGES[BLOCK_REASON_FULL])
        raise error.add_extra({"alternatives": alternatives})

    # ブロック: それ以外は、押せない理由を返す
    error = DomainError(HTTPStatus.CONFLICT, "slot_blocked", BLOCK_REASON_MESSAGES[block_reason])
    raise error.add_extra({"reason": block_reason})


def submit_shift(context: RequestContext, request: ShiftRequest, ignore_deadline: bool = False) -> dict[str, Any]:
    """シフトを提出して確定する関数。上限の確認から登録までを1つのトランザクションで行う。
    なぜ1つのトランザクション: 同時に押されても、上限人数を超えて確定させないため。
    BEGIN IMMEDIATE で書き込みロックを先に取るので、「数える→登録」の間に他のリクエストは割り込めない。
    context: RequestContext DB接続と現在時刻（現在時刻は押下時刻として記録する）。
    request: ShiftRequest 誰の・どの枠の・どの時間のシフトか。
    ignore_deadline: bool 管理者の手動追加で、提出期限後も許可するか。
    戻り値: dict 確定したシフト。拒否のときは DomainError。
    """

    _validate_time_order(request.times.start_time, request.times.end_time)

    with immediate_transaction(context.connection):
        # ブロック: 同じ枠への二重提出を拒否する
        if shift_repository.has_shift(context.connection, request.user_email, request.slot_key):
            raise DomainError(HTTPStatus.CONFLICT, "already_submitted", "この枠はすでに提出済みです")

        # ブロック: 受付ルールと上限を確認する（管理者の手動追加は期限後でも通す）
        _raise_if_slot_blocked(context, request.slot_key, ignore_deadline)

        # ブロック: 確定して登録する（押下時刻はサーバー時刻のミリ秒）
        submitted_at_ms = int(context.now.timestamp() * MILLISECONDS_PER_SECOND)
        shift_id = shift_repository.insert_shift(context.connection, request, submitted_at_ms)

    return _get_saved_shift(context.connection, shift_id)


def add_shift_as_admin(context: RequestContext, request: ShiftRequest) -> dict[str, Any]:
    """管理者として、誰かのシフトを手動で追加する関数。提出期限後でも追加できるが、満員・営業しない日・日曜は拒否する。
    context: RequestContext DB接続と現在時刻。
    request: ShiftRequest 追加するシフト。メールの大文字小文字は区別しない。
    戻り値: dict 追加したシフト。許可リストにいない人なら DomainError(404)。
    """

    # ブロック: 対象の利用者が許可リストにいる有効な人か確認する
    normalized_email = normalize_email(request.user_email)
    if user_service.find_active_user(context.connection, normalized_email) is None:
        raise DomainError(HTTPStatus.NOT_FOUND, "user_not_found", "利用者が見つかりません")

    # ブロック: 提出と同じ検証で登録する（期限後だけ許可する）
    return submit_shift(context, request.replace_email(normalized_email), ignore_deadline=True)


def _get_existing_shift(connection: Connection, shift_id: int) -> dict[str, Any]:
    """シフトを取得し、存在を確認する関数。
    connection: Connection DB接続。
    shift_id: int シフトのID。
    戻り値: dict 対象のシフト。無ければ DomainError(404)。
    """

    shift = shift_repository.get_shift(connection, shift_id)
    if shift is None:
        raise _build_shift_not_found_error()
    return shift


def _build_shift_not_found_error() -> DomainError:
    """シフトが無いときの例外を作る関数。
    戻り値: DomainError 404の例外。raise して使う。
    """

    return DomainError(HTTPStatus.NOT_FOUND, "shift_not_found", "シフトが見つかりません")


def _check_own_shift_editable(context: RequestContext, own_shift: OwnedShift) -> None:
    """本人が変更・取消できるシフトか確認する関数。
    context: RequestContext DB接続と現在時刻。
    own_shift: OwnedShift シフトのIDと、操作する本人のメール。
    戻り値: なし。他人のシフトなら DomainError(404)、期限後なら DomainError(409)。
    """

    # ブロック: 持ち主を確認する（他人のシフトは「無い」と同じ応答にして、存在を教えない）
    shift = _get_existing_shift(context.connection, own_shift.shift_id)
    if shift["user_email"] != own_shift.owner_email:
        raise _build_shift_not_found_error()

    # ブロック: 本人の操作は、提出期限前だけ許可する
    if is_past_deadline(shift["slot_key"], context.now):
        raise DomainError(HTTPStatus.CONFLICT, "deadline_passed", "提出期限を過ぎているため変更できません")


def update_own_shift(context: RequestContext, own_shift: OwnedShift, change: ShiftChange) -> dict[str, Any]:
    """自分のシフトの時間・備考を変更する関数。
    context: RequestContext DB接続と現在時刻。
    own_shift: OwnedShift 変更するシフトのIDと、操作する本人のメール。
    change: ShiftChange 新しい開始・終了・備考。
    戻り値: dict 変更後のシフト。
    """

    _validate_time_order(change.start_time, change.end_time)
    with immediate_transaction(context.connection):
        _check_own_shift_editable(context, own_shift)
        shift_repository.update_shift(context.connection, own_shift.shift_id, change)

    return _get_saved_shift(context.connection, own_shift.shift_id)


def cancel_own_shift(context: RequestContext, own_shift: OwnedShift) -> None:
    """自分のシフトをキャンセルする関数。
    context: RequestContext DB接続と現在時刻。
    own_shift: OwnedShift 取り消すシフトのIDと、操作する本人のメール。
    戻り値: なし。
    """

    with immediate_transaction(context.connection):
        _check_own_shift_editable(context, own_shift)
        shift_repository.delete_shift(context.connection, own_shift.shift_id)


def cancel_shift_as_admin(context: RequestContext, shift_id: int) -> None:
    """管理者として、確定済みのシフトを取り消す関数。期限後でも取り消せる。
    context: RequestContext DB接続と現在時刻。
    shift_id: int シフトのID。
    戻り値: なし。
    """

    with immediate_transaction(context.connection):
        _get_existing_shift(context.connection, shift_id)
        shift_repository.delete_shift(context.connection, shift_id)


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

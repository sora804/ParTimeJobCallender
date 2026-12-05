"""【API層】シフト・枠・シフト表・予想収入のエンドポイント（ログイン中の全員が使える）。

HTTPの入出力だけを行い、業務の判断は services に任せる。
"""

from datetime import date
from http import HTTPStatus
from typing import Any

from fastapi import APIRouter, Depends, Query, Response

from app.api.dependencies import AuthenticatedRequest, current_user, get_authenticated_request, get_connection
from app.api.schemas import IncomeOut, ScheduleDay, ShiftCreate, ShiftOut, ShiftUpdate, SlotOut
from app.domain.shift_inputs import OwnedShift, ShiftChange, ShiftRequest
from app.infrastructure.database import Connection
from app.services import schedule_service, shift_service, slot_service

router = APIRouter(tags=["shifts"])


@router.get("/slots", response_model=list[SlotOut])
def list_slots(
    month: str = Query(pattern=r"^\d{4}-(0[1-9]|1[0-2])$"),
    caller: AuthenticatedRequest = Depends(get_authenticated_request),
) -> list[dict[str, Any]]:
    """月の枠の一覧。残枠と、押せる/押せないの状態を返す。
    \f
    month: str "YYYY-MM" 形式の月。
    caller: AuthenticatedRequest ログイン中の利用者からのリクエスト（ログイン確認のため受け取る）。
    戻り値: list[SlotOut] その月の全日 × ランチ・ディナーの枠。
    """

    return slot_service.list_month_slots(caller.context, month)


@router.post("/shifts", response_model=ShiftOut, status_code=HTTPStatus.CREATED)
def create_shift(
    body: ShiftCreate, caller: AuthenticatedRequest = Depends(get_authenticated_request)
) -> dict[str, Any]:
    """シフト提出。空きがあれば早い者勝ちで自動承認し、確定する。
    同時に押されても、上限を超えて確定しない（満員なら 409 slot_full と、別の空き枠を返す）。
    \f
    body: ShiftCreate 提出内容。
    caller: AuthenticatedRequest ログイン中の利用者からのリクエスト。
    戻り値: ShiftOut 確定したシフト（201）。
    """

    times = ShiftChange(body.start_time, body.end_time, body.note)
    request = ShiftRequest(caller.user["email"], body.slot_key, times)
    return shift_service.submit_shift(caller.context, request)


@router.get("/shifts/me", response_model=list[ShiftOut])
def list_my_shifts(
    connection: Connection = Depends(get_connection),
    user: dict[str, Any] = Depends(current_user),
) -> list[dict[str, Any]]:
    """自分の確定済みシフトの一覧。
    \f
    user: dict ログイン中の利用者。
    戻り値: list[ShiftOut] 枠の順のシフト。
    """

    return shift_service.list_my_shifts(connection, user["email"])


@router.patch("/shifts/{shift_id}", response_model=ShiftOut)
def update_shift(
    shift_id: int, body: ShiftUpdate, caller: AuthenticatedRequest = Depends(get_authenticated_request)
) -> dict[str, Any]:
    """自分のシフトの時間・備考を変更する。提出期限後は変更できない（409 deadline_passed）。
    \f
    shift_id: int シフトのID。
    body: ShiftUpdate 新しい時間と備考。
    caller: AuthenticatedRequest ログイン中の利用者からのリクエスト。
    戻り値: ShiftOut 変更後のシフト。
    """

    change = ShiftChange(body.start_time, body.end_time, body.note)
    own_shift = OwnedShift(shift_id, caller.user["email"])
    return shift_service.update_own_shift(caller.context, own_shift, change)


@router.delete("/shifts/{shift_id}", status_code=HTTPStatus.NO_CONTENT)
def cancel_shift(shift_id: int, caller: AuthenticatedRequest = Depends(get_authenticated_request)) -> Response:
    """自分のシフトをキャンセルする。提出期限後はできない（409 deadline_passed）。
    \f
    なぜ DELETE: キャンセルは「確定済みシフトを無くす」操作で、画面側もシフトを取り除くため。
    shift_id: int シフトのID。
    caller: AuthenticatedRequest ログイン中の利用者からのリクエスト。
    戻り値: なし（204）。
    """

    shift_service.cancel_own_shift(caller.context, OwnedShift(shift_id, caller.user["email"]))
    return Response(status_code=HTTPStatus.NO_CONTENT)


@router.get("/schedule", response_model=list[ScheduleDay])
def get_schedule(
    week: date,
    connection: Connection = Depends(get_connection),
    _user: dict[str, Any] = Depends(current_user),
) -> list[dict[str, Any]]:
    """シフト表（週）。月曜〜土曜の6日分を、枠ごとの名簿つきで返す。日曜は休みなので含めない。
    \f
    week: date その週の任意の日（"YYYY-MM-DD"）。
    戻り値: list[ScheduleDay] 月曜から土曜までの6日分。
    """

    return schedule_service.get_week_schedule(connection, week)


@router.get("/income", response_model=IncomeOut)
def get_income(
    connection: Connection = Depends(get_connection),
    user: dict[str, Any] = Depends(current_user),
) -> dict[str, Any]:
    """予想収入（後回しの機能）。確定シフトの件数と合計時間を返す（金額への換算はフロント）。
    \f
    user: dict ログイン中の利用者。
    戻り値: IncomeOut 確定シフトの件数と合計時間。
    """

    return schedule_service.calculate_income(connection, user["email"])

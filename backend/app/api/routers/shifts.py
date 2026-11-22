"""【API層】シフト・枠・シフト表・予想収入のエンドポイント（ログイン中の全員が使える）。

HTTPの入出力だけを行い、業務の判断は services に任せる。
"""

from datetime import date, datetime
from typing import Any

from fastapi import APIRouter, Depends, Query, Response

from app.api.dependencies import current_user, get_connection, get_now
from app.api.schemas import IncomeOut, ScheduleDay, ShiftCreate, ShiftOut, ShiftUpdate, SlotOut
from app.infrastructure.database import Connection
from app.services import schedule_service, shift_service, slot_service

router = APIRouter(tags=["shifts"])


# 月の枠の一覧。残枠と、押せる/押せないの状態を返す。
# month: str "YYYY-MM" 形式の月。
# 戻り値: list[SlotOut] その月の全日 × ランチ・ディナーの枠。
@router.get("/slots", response_model=list[SlotOut])
def list_slots(
    month: str = Query(pattern=r"^\d{4}-(0[1-9]|1[0-2])$"),
    connection: Connection = Depends(get_connection),
    now: datetime = Depends(get_now),
    _user: dict[str, Any] = Depends(current_user),
) -> list[dict[str, Any]]:
    return slot_service.list_month_slots(connection, now, month)


# シフト提出。空きがあれば早い者勝ちで自動承認し、確定する。
# 同時に押されても、上限を超えて確定しない（満員なら 409 slot_full と、別の空き枠を返す）。
# body: ShiftCreate 提出内容。
# 戻り値: ShiftOut 確定したシフト（201）。
@router.post("/shifts", response_model=ShiftOut, status_code=201)
def create_shift(
    body: ShiftCreate,
    connection: Connection = Depends(get_connection),
    now: datetime = Depends(get_now),
    user: dict[str, Any] = Depends(current_user),
) -> dict[str, Any]:
    return shift_service.submit_shift(
        connection, now, user["email"], body.slot_key, body.start_time, body.end_time, body.note
    )


# 自分の確定済みシフトの一覧。
# user: dict ログイン中の利用者。
# 戻り値: list[ShiftOut] 枠の順のシフト。
@router.get("/shifts/me", response_model=list[ShiftOut])
def list_my_shifts(
    connection: Connection = Depends(get_connection),
    user: dict[str, Any] = Depends(current_user),
) -> list[dict[str, Any]]:
    return shift_service.list_my_shifts(connection, user["email"])


# 自分のシフトの時間・備考を変更する。提出期限後は変更できない（409 deadline_passed）。
# shift_id: int シフトのID。
# body: ShiftUpdate 新しい時間と備考。
# 戻り値: ShiftOut 変更後のシフト。
@router.patch("/shifts/{shift_id}", response_model=ShiftOut)
def update_shift(
    shift_id: int,
    body: ShiftUpdate,
    connection: Connection = Depends(get_connection),
    now: datetime = Depends(get_now),
    user: dict[str, Any] = Depends(current_user),
) -> dict[str, Any]:
    return shift_service.update_own_shift(
        connection, now, shift_id, user["email"], body.start_time, body.end_time, body.note
    )


# 自分のシフトをキャンセルする。提出期限後はできない（409 deadline_passed）。
# なぜ DELETE: キャンセルは「確定済みシフトを無くす」操作で、画面側もシフトを取り除くため。
# shift_id: int シフトのID。
# 戻り値: なし（204）。
@router.delete("/shifts/{shift_id}", status_code=204)
def cancel_shift(
    shift_id: int,
    connection: Connection = Depends(get_connection),
    now: datetime = Depends(get_now),
    user: dict[str, Any] = Depends(current_user),
) -> Response:
    shift_service.cancel_own_shift(connection, now, shift_id, user["email"])
    return Response(status_code=204)


# シフト表（週）。月曜〜土曜の6日分を、枠ごとの名簿つきで返す。日曜は休みなので含めない。
# week: date その週の任意の日（"YYYY-MM-DD"）。
# 戻り値: list[ScheduleDay] 月曜から土曜までの6日分。
@router.get("/schedule", response_model=list[ScheduleDay])
def get_schedule(
    week: date,
    connection: Connection = Depends(get_connection),
    _user: dict[str, Any] = Depends(current_user),
) -> list[dict[str, Any]]:
    return schedule_service.get_week_schedule(connection, week)


# 予想収入（後回しの機能）。確定シフトの件数と合計時間を返す（金額への換算はフロント）。
# user: dict ログイン中の利用者。
# 戻り値: IncomeOut 確定シフトの件数と合計時間。
@router.get("/income", response_model=IncomeOut)
def get_income(
    connection: Connection = Depends(get_connection),
    user: dict[str, Any] = Depends(current_user),
) -> dict[str, Any]:
    return schedule_service.calculate_income(connection, user["email"])

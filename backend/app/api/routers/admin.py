"""【API層】管理のエンドポイント（店長・管理人のみ）。

全エンドポイントで require_manager を通す。バイトが呼ぶと 403。
店長と管理人は同じロール・同じ権限として扱う（docs/未決定.md の決定事項）。
HTTPの入出力だけを行い、業務の判断は services に任せる。
"""

from datetime import datetime
from typing import Any

from fastapi import APIRouter, Depends, Response

from app.api.dependencies import get_connection, get_now, require_manager
from app.api.schemas import (
    AdminShiftCreate,
    CapacityUpdate,
    ClosedDayIn,
    ClosedDayOut,
    ShiftOut,
    UserCreate,
    UserOut,
)
from app.infrastructure.database import Connection
from app.services import closed_day_service, shift_service, slot_service, user_service

router = APIRouter(prefix="/admin", tags=["admin"], dependencies=[Depends(require_manager)])


# 枠の人数を調整する。確定済みの人数未満にはできない（409）。
# slot_key: str 枠のキー。
# body: CapacityUpdate 新しい上限人数。
# 戻り値: dict 枠のキーと、変更後の上限人数。
@router.patch("/slots/{slot_key}")
def update_slot_capacity(
    slot_key: str,
    body: CapacityUpdate,
    connection: Connection = Depends(get_connection),
) -> dict[str, Any]:
    capacity = slot_service.set_slot_capacity(connection, slot_key, body.capacity)
    return {"slot_key": slot_key, "capacity": capacity}


# 全員の確定済みシフトの一覧。取消・手動追加の画面で使う。
# 戻り値: list[ShiftOut] 枠の順のシフト。
@router.get("/shifts", response_model=list[ShiftOut])
def list_all_shifts(connection: Connection = Depends(get_connection)) -> list[dict[str, Any]]:
    return shift_service.list_all_shifts(connection)


# 確定済みシフトを取り消す。提出期限後でも取り消せる。
# shift_id: int シフトのID。
# 戻り値: なし（204）。
@router.delete("/shifts/{shift_id}", status_code=204)
def cancel_shift(
    shift_id: int,
    connection: Connection = Depends(get_connection),
    now: datetime = Depends(get_now),
) -> Response:
    shift_service.cancel_shift_as_admin(connection, now, shift_id)
    return Response(status_code=204)


# シフトの手動追加。提出期限後でも追加できるが、満員・営業しない日・日曜は拒否する。
# body: AdminShiftCreate 誰の・どの枠の・どの時間のシフトか。
# 戻り値: ShiftOut 追加したシフト（201）。
@router.post("/shifts", response_model=ShiftOut, status_code=201)
def add_shift(
    body: AdminShiftCreate,
    connection: Connection = Depends(get_connection),
    now: datetime = Depends(get_now),
) -> dict[str, Any]:
    return shift_service.add_shift_as_admin(
        connection, now, body.user_email, body.slot_key, body.start_time, body.end_time, body.note
    )


# 許可リスト（利用者）の一覧。
# 戻り値: list[UserOut] メールアドレス順の利用者。
@router.get("/users", response_model=list[UserOut])
def list_users(connection: Connection = Depends(get_connection)) -> list[dict[str, Any]]:
    return user_service.list_users(connection)


# 許可リストに利用者を追加する。@gmail.com のみ。メールは小文字にそろえる。
# body: UserCreate メール・名前・ロール。
# 戻り値: UserOut 追加した利用者（201）。
@router.post("/users", response_model=UserOut, status_code=201)
def add_user(body: UserCreate, connection: Connection = Depends(get_connection)) -> dict[str, Any]:
    return user_service.add_user(connection, body.email, body.name, body.role)


# 許可リストから利用者を削除する。その人のセッションとシフトも消える。自分自身は削除できない。
# email: str 削除するメールアドレス。
# 戻り値: なし（204）。
@router.delete("/users/{email}", status_code=204)
def remove_user(
    email: str,
    connection: Connection = Depends(get_connection),
    manager: dict[str, Any] = Depends(require_manager),
) -> Response:
    user_service.remove_user(connection, manager["email"], email)
    return Response(status_code=204)


# 営業しない日の一覧。
# 戻り値: list[ClosedDayOut] 日付順。
@router.get("/closed-days", response_model=list[ClosedDayOut])
def list_closed_days(connection: Connection = Depends(get_connection)) -> list[dict[str, Any]]:
    return closed_day_service.list_closed_days(connection)


# 営業しない日を追加する。日曜は常に休みなので、設定不要。
# body: ClosedDayIn 日付と理由。
# 戻り値: ClosedDayOut 追加した日（201）。
@router.post("/closed-days", response_model=ClosedDayOut, status_code=201)
def add_closed_day(body: ClosedDayIn, connection: Connection = Depends(get_connection)) -> dict[str, Any]:
    return closed_day_service.add_closed_day(connection, body.date, body.reason)


# 営業しない日を削除する。
# closed_date: str "YYYY-MM-DD"。
# 戻り値: なし（204）。
@router.delete("/closed-days/{closed_date}", status_code=204)
def remove_closed_day(closed_date: str, connection: Connection = Depends(get_connection)) -> Response:
    closed_day_service.remove_closed_day(connection, closed_date)
    return Response(status_code=204)

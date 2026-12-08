"""【API層】管理のエンドポイント（店長・管理人のみ）。

全エンドポイントで require_manager を通す。バイトが呼ぶと 403。
店長と管理人は同じロール・同じ権限として扱う（docs-JA/未決定.md の決定事項）。
HTTPの入出力だけを行い、業務の判断は services に任せる。
"""

from http import HTTPStatus
from typing import Any

from fastapi import APIRouter, Depends, Response

from app.api.dependencies import get_connection, get_request_context, require_manager
from app.api.schemas import (
    AdminShiftCreate,
    CapacityUpdate,
    ClosedDayIn,
    ClosedDayOut,
    ShiftOut,
    UserCreate,
    UserOut,
)
from app.domain.shift_inputs import ShiftChange, ShiftRequest
from app.domain.user_inputs import SeedUser
from app.infrastructure.database import Connection
from app.services import closed_day_service, shift_service, slot_service, user_service
from app.services.request_context import RequestContext

router = APIRouter(prefix="/admin", tags=["admin"], dependencies=[Depends(require_manager)])


@router.patch("/slots/{slot_key}")
def update_slot_capacity(
    slot_key: str,
    body: CapacityUpdate,
    connection: Connection = Depends(get_connection),
) -> dict[str, Any]:
    """枠の人数を調整する。確定済みの人数未満にはできない（409）。
    \f
    slot_key: str 枠のキー。
    body: CapacityUpdate 新しい上限人数。
    戻り値: dict 枠のキーと、変更後の上限人数。
    """

    capacity = slot_service.set_slot_capacity(connection, slot_key, body.capacity)
    return {"slot_key": slot_key, "capacity": capacity}


@router.get("/shifts", response_model=list[ShiftOut])
def list_all_shifts(connection: Connection = Depends(get_connection)) -> list[dict[str, Any]]:
    """全員の確定済みシフトの一覧。取消・手動追加の画面で使う。
    \f
    戻り値: list[ShiftOut] 枠の順のシフト。
    """

    return shift_service.list_all_shifts(connection)


@router.delete("/shifts/{shift_id}", status_code=HTTPStatus.NO_CONTENT)
def cancel_shift(shift_id: int, context: RequestContext = Depends(get_request_context)) -> Response:
    """確定済みシフトを取り消す。提出期限後でも取り消せる。
    \f
    shift_id: int シフトのID。
    戻り値: なし（204）。
    """

    shift_service.cancel_shift_as_admin(context, shift_id)
    return Response(status_code=HTTPStatus.NO_CONTENT)


@router.post("/shifts", response_model=ShiftOut, status_code=HTTPStatus.CREATED)
def add_shift(body: AdminShiftCreate, context: RequestContext = Depends(get_request_context)) -> dict[str, Any]:
    """シフトの手動追加。提出期限後でも追加できるが、満員・営業しない日・日曜は拒否する。
    \f
    body: AdminShiftCreate 誰の・どの枠の・どの時間のシフトか。
    戻り値: ShiftOut 追加したシフト（201）。
    """

    times = ShiftChange(body.start_time, body.end_time, body.note)
    return shift_service.add_shift_as_admin(context, ShiftRequest(body.user_email, body.slot_key, times))


@router.get("/users", response_model=list[UserOut])
def list_users(connection: Connection = Depends(get_connection)) -> list[dict[str, Any]]:
    """許可リスト（利用者）の一覧。
    \f
    戻り値: list[UserOut] メールアドレス順の利用者。
    """

    return user_service.list_users(connection)


@router.post("/users", response_model=UserOut, status_code=HTTPStatus.CREATED)
def add_user(body: UserCreate, connection: Connection = Depends(get_connection)) -> dict[str, Any]:
    """許可リストに利用者を追加する。@gmail.com のみ。メールは小文字にそろえる。
    \f
    body: UserCreate メール・名前・ロール。
    戻り値: UserOut 追加した利用者（201）。
    """

    new_user = SeedUser(email=body.email, name=body.name, role=body.role)
    return user_service.add_user(connection, new_user)


@router.delete("/users/{email}", status_code=HTTPStatus.NO_CONTENT)
def remove_user(email: str, connection: Connection = Depends(get_connection)) -> Response:
    """許可リストから利用者を削除する。その人のセッションとシフトも消える。店長・管理人は削除できない。
    \f
    email: str 削除するメールアドレス。
    戻り値: なし（204）。
    """

    user_service.remove_user(connection, email)
    return Response(status_code=HTTPStatus.NO_CONTENT)


@router.get("/closed-days", response_model=list[ClosedDayOut])
def list_closed_days(connection: Connection = Depends(get_connection)) -> list[dict[str, Any]]:
    """営業しない日の一覧。
    \f
    戻り値: list[ClosedDayOut] 日付順。
    """

    return closed_day_service.list_closed_days(connection)


@router.post("/closed-days", response_model=ClosedDayOut, status_code=HTTPStatus.CREATED)
def add_closed_day(body: ClosedDayIn, connection: Connection = Depends(get_connection)) -> dict[str, Any]:
    """営業しない日を追加する。日曜は常に休みなので、設定不要。
    \f
    body: ClosedDayIn 日付と理由。
    戻り値: ClosedDayOut 追加した日（201）。
    """

    return closed_day_service.add_closed_day(connection, body.date, body.reason)


@router.delete("/closed-days/{closed_date}", status_code=HTTPStatus.NO_CONTENT)
def remove_closed_day(closed_date: str, connection: Connection = Depends(get_connection)) -> Response:
    """営業しない日を削除する。
    \f
    closed_date: str "YYYY-MM-DD"。
    戻り値: なし（204）。
    """

    closed_day_service.remove_closed_day(connection, closed_date)
    return Response(status_code=HTTPStatus.NO_CONTENT)

"""【API層】APIの入出力の型。

なぜここに集める: FastAPIがこの型からOpenAPI（仕様書）を自動で作る。フロントはこの仕様書から型を作れるため、
コードと仕様書がずれない（docs-JA/backend/技術スタック.md のFastAPIを選んだ理由）。
"""

import re
from datetime import date

from pydantic import BaseModel, Field, field_validator

from app.domain.rules import SlotKey, split_slot_key
from app.domain.shift_inputs import ShiftChange

_HH_MM_TIME_PATTERN = re.compile(r"^([01]\d|2[0-3]):[0-5]\d$")

# 入力の文字数の上限。画面に収まり、DBが不必要に大きくならない長さにする。
NOTE_MAX_LENGTH = 500
USER_NAME_MAX_LENGTH = 100
CLOSED_DAY_REASON_MAX_LENGTH = 200


def _validate_time(value: str) -> str:
    """ "HH:MM" 形式の時刻か検証する関数。
    value: str 検証する文字列。
    戻り値: str 正しければそのまま返す。誤っていれば ValueError。
    """

    if not _HH_MM_TIME_PATTERN.match(value):
        raise ValueError('時刻は "HH:MM" の形式で入力してください')
    return value


def _validate_slot_key(value: str) -> str:
    """枠のキーの形式を検証する関数。
    value: str 検証する文字列。
    戻り値: str 正しければそのまま返す。誤っていれば ValueError。
    """

    split_slot_key(SlotKey(value))
    return value


class UserOut(BaseModel):
    email: str
    name: str
    role: str
    active: bool


class ShiftOut(BaseModel):
    id: int
    user_email: str
    user_name: str
    slot_key: str
    start_time: str
    end_time: str
    note: str


class ShiftUpdate(BaseModel):
    """シフト変更の入力（時間と備考）。"""

    start_time: str
    end_time: str
    note: str = Field(default="", max_length=NOTE_MAX_LENGTH)

    _check_start = field_validator("start_time")(_validate_time)
    _check_end = field_validator("end_time")(_validate_time)

    def build_change(self) -> ShiftChange:
        """入力を、業務処理に渡す時間と備考にする関数。
        戻り値: ShiftChange 開始・終了・備考。
        """

        return ShiftChange(self.start_time, self.end_time, self.note)


class ShiftCreate(ShiftUpdate):
    """シフト提出の入力。時間と備考に、枠を加える。"""

    slot_key: str

    _check_slot_key = field_validator("slot_key")(_validate_slot_key)


class AdminShiftCreate(ShiftCreate):
    """管理者による手動追加の入力。誰のシフトかを指定する。"""

    user_email: str


class SlotOut(BaseModel):
    slot_key: str
    date: date
    kind: str
    capacity: int
    confirmed_count: int
    # 押せるなら None。押せないなら理由（sunday / closed_day / before_open / after_deadline / full）。
    blocked_reason: str | None


class ScheduleDay(BaseModel):
    date: date
    lunch: list[ShiftOut]
    dinner: list[ShiftOut]


class IncomeOut(BaseModel):
    shift_count: int
    total_hours: float


class DevLoginIn(BaseModel):
    email: str


class GoogleLoginIn(BaseModel):
    id_token: str


class CapacityUpdate(BaseModel):
    capacity: int = Field(ge=0)


class UserCreate(BaseModel):
    email: str
    name: str = Field(min_length=1, max_length=USER_NAME_MAX_LENGTH)
    role: str = Field(pattern="^(worker|manager)$")


class ClosedDayIn(BaseModel):
    date: date
    reason: str = Field(default="", max_length=CLOSED_DAY_REASON_MAX_LENGTH)


class ClosedDayOut(BaseModel):
    date: date
    reason: str

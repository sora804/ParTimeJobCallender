"""【サービス層】シフト表（週）と予想収入の業務処理。読み取り専用。"""

from datetime import date, timedelta
from typing import Any

from app.domain.rules import SLOT_TIMES_KINDS, build_slot_key
from app.infrastructure.database import Connection
from app.repositories import shifts as shift_repository


def _work_hours(start_time: str, end_time: str) -> float:
    """勤務時間（時間単位）を求める関数。
    start_time: str 開始 "HH:MM"。
    end_time: str 終了 "HH:MM"。
    戻り値: float 勤務時間。終了が開始以前なら0。
    """

    # ブロック: "HH:MM" を分に直して差を取る
    def to_minutes(value: str) -> int:
        return int(value[:2]) * 60 + int(value[3:])

    minutes = to_minutes(end_time) - to_minutes(start_time)
    return minutes / 60 if minutes > 0 else 0.0


def get_week_schedule(connection: Connection, week: date) -> list[dict[str, Any]]:
    """週のシフト表を作る関数。月曜〜土曜の6日分を、枠ごとの名簿つきで返す。日曜は休みなので含めない。
    connection: Connection DB接続。
    week: date その週の任意の日。
    戻り値: list[dict] 月曜から土曜までの6日分。
    """

    # ブロック: その週の月曜を求め、月曜〜土曜のシフトをまとめて取得する
    monday = week - timedelta(days=week.weekday())
    sunday = monday + timedelta(days=6)
    shifts = shift_repository.list_shifts_in_range(connection, monday.isoformat(), sunday.isoformat())

    # ブロック: 日ごと・枠ごとに振り分ける
    days: list[dict[str, Any]] = []
    for offset in range(6):
        day = monday + timedelta(days=offset)
        day_shifts = {
            slot_kind: [shift for shift in shifts if shift["slot_key"] == build_slot_key(day, slot_kind)]
            for slot_kind in SLOT_TIMES_KINDS
        }
        days.append({"date": day, "lunch": day_shifts["lunch"], "dinner": day_shifts["dinner"]})
    return days


def calculate_income(connection: Connection, user_email: str) -> dict[str, Any]:
    """予想収入の元データを求める関数。確定シフトを全件、単純に合計する（日払いなどは考慮しない）。
    時給はアプリに登録が無いため、合計時間と件数だけ返す（金額への換算はフロント）。
    connection: Connection DB接続。
    user_email: str 利用者のメール。
    戻り値: dict 確定シフトの件数 shift_count と合計時間 total_hours。
    """

    shifts = shift_repository.list_shifts_by_user(connection, user_email)
    total_hours = sum(_work_hours(shift["start_time"], shift["end_time"]) for shift in shifts)
    return {"shift_count": len(shifts), "total_hours": total_hours}

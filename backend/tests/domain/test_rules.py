"""受付ルールの単体テスト。境界の前後（1ミリ秒、1マイクロ秒）を確認する。"""

from datetime import date, datetime, timedelta
from typing import get_args

import pytest

from app.domain.rules import (
    BLOCK_REASON_AFTER_DEADLINE,
    BLOCK_REASON_BEFORE_OPEN,
    BLOCK_REASON_CLOSED_DAY,
    BLOCK_REASON_FULL,
    BLOCK_REASON_SUNDAY,
    JST,
    SLOT_KINDS_IN_ORDER,
    LunchOrDinner,
    SlotKey,
    SlotOccupancy,
    SubmitCondition,
    build_slot_key,
    get_block_reason,
    get_opening_time,
    get_submission_deadline,
    is_allowed_email,
    is_past_deadline,
    normalize_email,
    split_slot_key,
)

LUNCH = SlotKey("2026-12-01-lunch")
DINNER = SlotKey("2026-12-01-dinner")
IN_SUBMISSION_PERIOD = datetime(2026, 11, 28, 12, 0, tzinfo=JST)


class TestSlotKey:
    def test_split_returns_parts_of_built_key(self):
        """作ったキーを分解すると元に戻る。"""

        assert build_slot_key(date(2026, 12, 1), "dinner") == DINNER
        assert split_slot_key(DINNER) == (date(2026, 12, 1), "dinner")

    @pytest.mark.parametrize(
        "bad_key",
        [
            "",
            "2026-12-01",
            "2026-12-01-",
            "2026-12-01-breakfast",
            "2026-13-01-lunch",
            "2026-02-30-lunch",
            "20261201-lunch",
            "x",
        ],
    )
    def test_invalid_key_raises_value_error(self, bad_key):
        """形式が正しくないキーはエラー。"""

        with pytest.raises(ValueError):
            split_slot_key(SlotKey(bad_key))

    def test_lunch_or_dinner_type_matches_slot_kinds(self):
        """時間帯の型と一覧の値が一致する。"""

        assert get_args(LunchOrDinner) == SLOT_KINDS_IN_ORDER


class TestDeadlineAndOpening:
    def test_lunch_deadline_is_midnight_before(self):
        """ランチの期限は前日24時。"""

        assert get_submission_deadline(LUNCH) == datetime(2026, 12, 1, 0, 0, tzinfo=JST)

    def test_dinner_deadline_is_3pm_same_day(self):
        """ディナーの期限は当日15時。"""

        assert get_submission_deadline(DINNER) == datetime(2026, 12, 1, 15, 0, tzinfo=JST)

    def test_opening_is_midnight_7_days_before(self):
        """受付開始は7日前の0時。"""

        assert get_opening_time(LUNCH) == datetime(2026, 11, 24, 0, 0, tzinfo=JST)

    def test_past_deadline_from_exact_deadline(self):
        """期限ちょうどから期限後。"""

        deadline = get_submission_deadline(DINNER)
        assert is_past_deadline(DINNER, deadline - timedelta(microseconds=1)) is False
        assert is_past_deadline(DINNER, deadline) is True


class TestBlockReason:
    def test_open_when_in_period_and_not_full(self):
        """受付期間内で空きがあれば押せる。"""

        assert get_block_reason(LUNCH, SubmitCondition(IN_SUBMISSION_PERIOD, set()), SlotOccupancy(0, 3)) is None

    def test_blocked_on_sunday(self):
        """日曜は押せない。"""

        assert (
            get_block_reason(
                SlotKey("2026-11-29-lunch"), SubmitCondition(IN_SUBMISSION_PERIOD, set()), SlotOccupancy(0, 3)
            )
            == BLOCK_REASON_SUNDAY
        )

    def test_blocked_on_closed_day(self):
        """営業しない日は押せない。"""

        assert (
            get_block_reason(LUNCH, SubmitCondition(IN_SUBMISSION_PERIOD, {"2026-12-01"}), SlotOccupancy(0, 3))
            == BLOCK_REASON_CLOSED_DAY
        )

    def test_blocked_before_opening_and_open_at_opening(self):
        """受付開始の直前は押せず、開始ちょうどから押せる。"""

        opening = get_opening_time(LUNCH)
        assert (
            get_block_reason(LUNCH, SubmitCondition(opening - timedelta(microseconds=1), set()), SlotOccupancy(0, 3))
            == BLOCK_REASON_BEFORE_OPEN
        )
        assert get_block_reason(LUNCH, SubmitCondition(opening, set()), SlotOccupancy(0, 3)) is None

    def test_lunch_after_deadline_from_midnight(self):
        """ランチは当日0時から期限後。"""

        deadline = get_submission_deadline(LUNCH)
        assert (
            get_block_reason(LUNCH, SubmitCondition(deadline - timedelta(microseconds=1), set()), SlotOccupancy(0, 3))
            is None
        )
        assert (
            get_block_reason(LUNCH, SubmitCondition(deadline, set()), SlotOccupancy(0, 3))
            == BLOCK_REASON_AFTER_DEADLINE
        )

    def test_dinner_after_deadline_from_3pm(self):
        """ディナーは当日15時から期限後。"""

        deadline = get_submission_deadline(DINNER)
        assert (
            get_block_reason(DINNER, SubmitCondition(deadline - timedelta(microseconds=1), set()), SlotOccupancy(0, 3))
            is None
        )
        assert (
            get_block_reason(DINNER, SubmitCondition(deadline, set()), SlotOccupancy(0, 3))
            == BLOCK_REASON_AFTER_DEADLINE
        )

    def test_full_when_count_reaches_capacity(self):
        """確定人数が上限に達したら満員。"""

        assert get_block_reason(LUNCH, SubmitCondition(IN_SUBMISSION_PERIOD, set()), SlotOccupancy(2, 3)) is None
        assert (
            get_block_reason(LUNCH, SubmitCondition(IN_SUBMISSION_PERIOD, set()), SlotOccupancy(3, 3))
            == BLOCK_REASON_FULL
        )

    def test_zero_capacity_is_always_full(self):
        """上限0の枠は常に満員。"""

        assert (
            get_block_reason(LUNCH, SubmitCondition(IN_SUBMISSION_PERIOD, set()), SlotOccupancy(0, 0))
            == BLOCK_REASON_FULL
        )

    def test_reason_priority_sunday_closed_before_open_after_deadline_full(self):
        """理由が複数あるときは、日曜、営業しない日、受付前、期限後、満員の順。"""

        # 日曜 + 営業しない日 + 満員 → 日曜
        assert (
            get_block_reason(
                SlotKey("2026-11-29-lunch"), SubmitCondition(IN_SUBMISSION_PERIOD, {"2026-11-29"}), SlotOccupancy(3, 3)
            )
            == BLOCK_REASON_SUNDAY
        )
        # 営業しない日 + 満員 → 営業しない日
        assert (
            get_block_reason(LUNCH, SubmitCondition(IN_SUBMISSION_PERIOD, {"2026-12-01"}), SlotOccupancy(3, 3))
            == BLOCK_REASON_CLOSED_DAY
        )
        # 期限後 + 満員 → 期限後
        assert (
            get_block_reason(
                LUNCH, SubmitCondition(datetime(2026, 12, 1, 9, 0, tzinfo=JST), set()), SlotOccupancy(3, 3)
            )
            == BLOCK_REASON_AFTER_DEADLINE
        )

    def test_utc_time_is_judged_by_jst_deadline(self):
        """UTCの時刻でも日本時間の期限で判定する。"""

        # 2026-11-30 15:00 UTC は 日本時間の 2026-12-01 00:00 = ランチの期限ちょうど
        utc_deadline = datetime.fromisoformat("2026-11-30T15:00:00+00:00")
        assert (
            get_block_reason(LUNCH, SubmitCondition(utc_deadline, set()), SlotOccupancy(0, 3))
            == BLOCK_REASON_AFTER_DEADLINE
        )


class TestEmail:
    def test_normalize_strips_and_lowercases(self):
        """前後の空白を除き、小文字にそろえる。"""

        assert normalize_email("  Tanaka.Taro@GMAIL.com ") == "tanaka.taro@gmail.com"

    @pytest.mark.parametrize("email", ["a@gmail.com", "tanaka.taro@gmail.com", "a.b+c@gmail.com"])
    def test_gmail_is_allowed(self, email):
        """gmailは利用できる。"""

        assert is_allowed_email(email) is True

    @pytest.mark.parametrize(
        "email", ["", "@gmail.com", "gmail.com", "a@example.com", "a@gmail.co", "a@gmail.com.evil.com"]
    )
    def test_non_gmail_or_incomplete_is_rejected(self, email):
        """gmail以外や、形式が不完全なものは利用できない。"""

        assert is_allowed_email(email) is False

    def test_uppercase_is_rejected_before_normalizing(self):
        """大文字のままでは判定しない、先にそろえる前提。"""

        assert is_allowed_email("A@GMAIL.COM") is False

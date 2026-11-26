"""受付ルールの単体テスト。境界の前後（1ミリ秒、1マイクロ秒）を確認する。"""

from datetime import date, datetime, timedelta
from typing import get_args

import pytest

from app.domain.rules import (
    JST,
    REASON_AFTER_DEADLINE,
    REASON_BEFORE_OPEN,
    REASON_CLOSED_DAY,
    REASON_FULL,
    REASON_SUNDAY,
    SLOT_TIMES_KINDS,
    LunchOrDinner,
    SlotKey,
    build_slot_key,
    get_block_reason,
    is_allowed_email,
    is_past_deadline,
    normalize_email,
    opening_time,
    split_slot_key,
    submission_deadline,
)

LUNCH = "2026-12-01-lunch"
DINNER = "2026-12-01-dinner"
IN_PERIOD = datetime(2026, 11, 28, 12, 0, tzinfo=JST)


class TestSlotKey:
    def test_作ったキーを分解すると元に戻る(self):
        assert build_slot_key(date(2026, 12, 1), "dinner") == DINNER
        assert split_slot_key(SlotKey(DINNER)) == (date(2026, 12, 1), "dinner")

    @pytest.mark.parametrize(
        "bad_key",
        ["", "2026-12-01", "2026-12-01-breakfast", "2026-13-01-lunch", "2026-02-30-lunch", "20261201-lunch", "x"],
    )
    def test_形式が正しくないキーはエラー(self, bad_key):
        with pytest.raises(ValueError):
            split_slot_key(SlotKey(bad_key))

    def test_時間帯の型と一覧の値が一致する(self):
        assert get_args(LunchOrDinner) == SLOT_TIMES_KINDS


class TestDeadlineAndOpening:
    def test_ランチの期限は前日24時(self):
        assert submission_deadline(LUNCH) == datetime(2026, 12, 1, 0, 0, tzinfo=JST)

    def test_ディナーの期限は当日15時(self):
        assert submission_deadline(DINNER) == datetime(2026, 12, 1, 15, 0, tzinfo=JST)

    def test_受付開始は7日前の0時(self):
        assert opening_time(LUNCH) == datetime(2026, 11, 24, 0, 0, tzinfo=JST)

    def test_期限ちょうどから期限後(self):
        deadline = submission_deadline(DINNER)
        assert is_past_deadline(DINNER, deadline - timedelta(microseconds=1)) is False
        assert is_past_deadline(DINNER, deadline) is True


class TestBlockReason:
    def test_受付期間内で空きがあれば押せる(self):
        assert get_block_reason(LUNCH, IN_PERIOD, set(), 0, 3) is None

    def test_日曜は押せない(self):
        assert get_block_reason("2026-11-29-lunch", IN_PERIOD, set(), 0, 3) == REASON_SUNDAY

    def test_営業しない日は押せない(self):
        assert get_block_reason(LUNCH, IN_PERIOD, {"2026-12-01"}, 0, 3) == REASON_CLOSED_DAY

    def test_受付開始の直前は押せず_開始ちょうどから押せる(self):
        opening = opening_time(LUNCH)
        assert get_block_reason(LUNCH, opening - timedelta(microseconds=1), set(), 0, 3) == REASON_BEFORE_OPEN
        assert get_block_reason(LUNCH, opening, set(), 0, 3) is None

    def test_ランチは当日0時から期限後(self):
        deadline = submission_deadline(LUNCH)
        assert get_block_reason(LUNCH, deadline - timedelta(microseconds=1), set(), 0, 3) is None
        assert get_block_reason(LUNCH, deadline, set(), 0, 3) == REASON_AFTER_DEADLINE

    def test_ディナーは当日15時から期限後(self):
        deadline = submission_deadline(DINNER)
        assert get_block_reason(DINNER, deadline - timedelta(microseconds=1), set(), 0, 3) is None
        assert get_block_reason(DINNER, deadline, set(), 0, 3) == REASON_AFTER_DEADLINE

    def test_確定人数が上限に達したら満員(self):
        assert get_block_reason(LUNCH, IN_PERIOD, set(), 2, 3) is None
        assert get_block_reason(LUNCH, IN_PERIOD, set(), 3, 3) == REASON_FULL

    def test_上限0の枠は常に満員(self):
        assert get_block_reason(LUNCH, IN_PERIOD, set(), 0, 0) == REASON_FULL

    def test_理由が複数あるときは_日曜_営業しない日_受付前_期限後_満員の順(self):
        # 日曜 + 営業しない日 + 満員 → 日曜
        assert get_block_reason("2026-11-29-lunch", IN_PERIOD, {"2026-11-29"}, 3, 3) == REASON_SUNDAY
        # 営業しない日 + 満員 → 営業しない日
        assert get_block_reason(LUNCH, IN_PERIOD, {"2026-12-01"}, 3, 3) == REASON_CLOSED_DAY
        # 期限後 + 満員 → 期限後
        assert get_block_reason(LUNCH, datetime(2026, 12, 1, 9, 0, tzinfo=JST), set(), 3, 3) == REASON_AFTER_DEADLINE

    def test_UTCの時刻でも日本時間の期限で判定する(self):
        # 2026-11-30 15:00 UTC は 日本時間の 2026-12-01 00:00 = ランチの期限ちょうど
        utc_deadline = datetime.fromisoformat("2026-11-30T15:00:00+00:00")
        assert get_block_reason(LUNCH, utc_deadline, set(), 0, 3) == REASON_AFTER_DEADLINE


class TestEmail:
    def test_前後の空白を除き_小文字にそろえる(self):
        assert normalize_email("  Tanaka.Taro@GMAIL.com ") == "tanaka.taro@gmail.com"

    @pytest.mark.parametrize("email", ["a@gmail.com", "tanaka.taro@gmail.com", "a.b+c@gmail.com"])
    def test_gmailは利用できる(self, email):
        assert is_allowed_email(email) is True

    @pytest.mark.parametrize(
        "email", ["", "@gmail.com", "gmail.com", "a@example.com", "a@gmail.co", "a@gmail.com.evil.com"]
    )
    def test_gmail以外や_形式が不完全なものは利用できない(self, email):
        assert is_allowed_email(email) is False

    def test_大文字のままでは判定しない_先にそろえる前提(self):
        assert is_allowed_email("A@GMAIL.COM") is False

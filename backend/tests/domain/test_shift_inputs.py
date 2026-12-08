"""シフトの入力の型の単体テスト。"""

from dataclasses import FrozenInstanceError

import pytest

from app.domain.shift_inputs import ShiftChange, ShiftRequest

SAMPLE_REQUEST = ShiftRequest("A@Gmail.com", "2026-12-01-lunch", ShiftChange("11:00", "15:00", "備考"))


class TestShiftRequest:
    def test_replace_email_replaces_only_email(self):
        """メールだけが差し替わり、枠・時間・備考はそのまま。"""

        replaced = SAMPLE_REQUEST.replace_email("a@gmail.com")
        assert replaced == ShiftRequest("a@gmail.com", SAMPLE_REQUEST.slot_key, SAMPLE_REQUEST.times)

    def test_replace_email_keeps_original(self):
        """元の入力は書き換わらない。"""

        SAMPLE_REQUEST.replace_email("a@gmail.com")
        assert SAMPLE_REQUEST.user_email == "A@Gmail.com"

    def test_cannot_be_modified(self):
        """作った後は書き換えられない（途中で値が変わる不具合を防ぐ）。"""

        with pytest.raises(FrozenInstanceError):
            SAMPLE_REQUEST.user_email = "b@gmail.com"  # type: ignore[misc]

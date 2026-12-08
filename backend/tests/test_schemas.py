"""APIの入力の型の単体テスト。"""

import pytest
from pydantic import ValidationError

from app.api.schemas import AdminShiftCreate, ShiftCreate, ShiftUpdate
from app.domain.shift_inputs import ShiftChange


class TestBuildChange:
    def test_builds_change_from_update(self):
        """開始・終了・備考が、そのまま業務処理の入力になる。"""

        body = ShiftUpdate(start_time="11:00", end_time="15:00", note="備考")
        assert body.build_change() == ShiftChange("11:00", "15:00", "備考")

    def test_create_inputs_share_change(self):
        """提出と手動追加も、同じ変換を使える。備考は省略すると空。"""

        fields = {"slot_key": "2026-12-01-lunch", "start_time": "11:00", "end_time": "15:00"}
        assert ShiftCreate(**fields).build_change() == ShiftChange("11:00", "15:00", "")
        assert AdminShiftCreate(**fields, user_email="a@gmail.com").build_change() == ShiftChange("11:00", "15:00", "")

    @pytest.mark.parametrize("field", ["start_time", "end_time", "slot_key"])
    def test_rejects_invalid_value(self, field: str):
        """形式が違う時刻・枠のキーは受け付けない。"""

        fields = {"slot_key": "2026-12-01-lunch", "start_time": "11:00", "end_time": "15:00", field: "x"}
        with pytest.raises(ValidationError):
            ShiftCreate(**fields)

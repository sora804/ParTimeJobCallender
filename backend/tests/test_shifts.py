"""シフト提出・変更・キャンセル・枠一覧・シフト表・予想収入のテスト。

前提: 現在時刻は 2026-11-24(火) 10:00。11-25 は水曜で受付中、11-29 は日曜、12-02 は受付開始前（11-25 0:00 から）。
"""

import threading
from datetime import datetime, timedelta

import pytest
from fastapi.testclient import TestClient

from app.domain.rules import JST
from app.domain.shift_inputs import ShiftChange
from tests.conftest import MANAGER, OTHER_WORKER, WORKER, build_shift_body, login_client

OPEN_LUNCH = "2026-11-25-lunch"
OPEN_DINNER = "2026-11-25-dinner"
FULL_SLOT_WORKERS = ["suzuki.misaki@gmail.com", "takahashi.ken@gmail.com", "ito.sakura@gmail.com"]


def fill_slot(app, slot_key: str, emails: list[str]) -> None:
    """指定した人たちで、枠を埋める関数。
    app: FastAPI テスト用のアプリ。
    slot_key: str 埋める枠。
    emails: list[str] 提出する人のメール。
    """

    for email in emails:
        with login_client(app, email) as client:
            response = client.post("/shifts", json=build_shift_body(slot_key))
            assert response.status_code == 201, response.text


class TestCreateShift:
    def test_submit_to_open_slot_is_confirmed(self, worker):
        """空きのある枠に提出すると確定する。"""

        response = worker.post("/shifts", json=build_shift_body(OPEN_LUNCH, ShiftChange("11:00", "15:00", "よろしく")))
        assert response.status_code == 201
        body = response.json()
        assert body["slot_key"] == OPEN_LUNCH
        assert body["user_email"] == WORKER
        assert body["user_name"] == "田中 太郎"
        assert (body["start_time"], body["end_time"], body["note"]) == ("11:00", "15:00", "よろしく")

    def test_not_logged_in_is_401(self, client):
        """未ログインは401。"""

        assert client.post("/shifts", json=build_shift_body(OPEN_LUNCH)).status_code == 401

    def test_confirmed_shift_appears_in_my_list(self, worker):
        """確定すると、自分のシフト一覧に出る。"""

        worker.post("/shifts", json=build_shift_body(OPEN_LUNCH))
        mine = worker.get("/shifts/me").json()
        assert [shift["slot_key"] for shift in mine] == [OPEN_LUNCH]

    def test_others_shifts_not_in_my_list(self, worker, other_worker):
        """他人のシフトは自分の一覧に出ない。"""

        other_worker.post("/shifts", json=build_shift_body(OPEN_LUNCH))
        assert worker.get("/shifts/me").json() == []

    def test_duplicate_submit_is_409(self, worker):
        """同じ枠への二重提出は409。"""

        worker.post("/shifts", json=build_shift_body(OPEN_LUNCH))
        response = worker.post("/shifts", json=build_shift_body(OPEN_LUNCH))
        assert response.status_code == 409
        assert response.json()["code"] == "already_submitted"

    @pytest.mark.parametrize(
        ("start", "end"),
        [("15:00", "11:00"), ("11:00", "11:00")],
    )
    def test_end_not_after_start_is_422(self, worker, start, end):
        """終了が開始以前なら422。"""

        response = worker.post("/shifts", json=build_shift_body(OPEN_LUNCH, ShiftChange(start, end, "")))
        assert response.status_code == 422
        assert response.json()["code"] == "invalid_time"

    @pytest.mark.parametrize("bad_time", ["25:00", "9:00", "11:60", "abc", ""])
    def test_invalid_time_format_is_422(self, worker, bad_time):
        """時刻の形式が正しくなければ422。"""

        response = worker.post("/shifts", json=build_shift_body(OPEN_LUNCH, ShiftChange(bad_time, "15:00", "")))
        assert response.status_code == 422
        assert response.json()["code"] == "invalid_request"

    @pytest.mark.parametrize("bad_key", ["2026-11-25", "2026-11-25-brunch", "2026-02-30-lunch", "x"])
    def test_invalid_slot_key_is_422(self, worker, bad_key):
        """枠のキーの形式が正しくなければ422。"""

        assert worker.post("/shifts", json=build_shift_body(bad_key)).status_code == 422

    def test_blocked_on_sunday(self, worker):
        """日曜は押せない。"""

        response = worker.post("/shifts", json=build_shift_body("2026-11-29-lunch"))
        assert response.status_code == 409
        assert response.json() == {"code": "slot_blocked", "message": "日曜は休みです", "reason": "sunday"}

    def test_blocked_on_closed_day(self, worker, manager):
        """営業しない日は押せない。"""

        manager.post("/admin/closed-days", json={"date": "2026-11-25", "reason": "臨時休業"})
        response = worker.post("/shifts", json=build_shift_body(OPEN_LUNCH))
        assert response.status_code == 409
        assert response.json()["reason"] == "closed_day"

    def test_blocked_before_opening(self, worker):
        """受付開始前は押せない。"""

        response = worker.post("/shifts", json=build_shift_body("2026-12-02-lunch"))
        assert response.status_code == 409
        assert response.json()["reason"] == "before_open"

    def test_blocked_after_deadline(self, worker):
        """提出期限後は押せない。"""

        # 今日(11-24)のランチの期限は当日0時で、すでに過ぎている
        response = worker.post("/shifts", json=build_shift_body("2026-11-24-lunch"))
        assert response.status_code == 409
        assert response.json()["reason"] == "after_deadline"

    def test_dinner_can_submit_until_just_before_3pm(self, worker, clock):
        """ディナーは当日15時の直前まで提出でき、15時で締め切る。"""

        clock.now = datetime(2026, 11, 24, 14, 59, 59, tzinfo=JST)
        assert (
            worker.post(
                "/shifts", json=build_shift_body("2026-11-24-dinner", ShiftChange("17:00", "22:00", ""))
            ).status_code
            == 201
        )

    def test_dinner_closes_at_exactly_3pm(self, worker, clock):
        """ディナーは15時ちょうどで締め切る。"""

        clock.now = datetime(2026, 11, 24, 15, 0, 0, tzinfo=JST)
        response = worker.post("/shifts", json=build_shift_body("2026-11-24-dinner", ShiftChange("17:00", "22:00", "")))
        assert response.status_code == 409
        assert response.json()["reason"] == "after_deadline"


class TestFullSlot:
    def test_full_slot_is_409_with_alternatives(self, app, worker):
        """満員の枠は409、slot_fullで、別の空き枠を案内する。"""

        fill_slot(app, OPEN_LUNCH, [OTHER_WORKER, *FULL_SLOT_WORKERS[:2]])

        response = worker.post("/shifts", json=build_shift_body(OPEN_LUNCH))

        assert response.status_code == 409
        body = response.json()
        assert body["code"] == "slot_full"
        assert "埋まっていました" in body["message"]
        # 別日の案内: 満員の枠を含まず、押せる枠だけを日付順に最大3件
        assert OPEN_LUNCH not in body["alternatives"]
        assert body["alternatives"] == ["2026-11-24-dinner", OPEN_DINNER, "2026-11-26-lunch"]

    def test_rejected_full_submit_creates_no_shift(self, app, worker):
        """満員で落ちた人のシフトは作られない。"""

        fill_slot(app, OPEN_LUNCH, [OTHER_WORKER, *FULL_SLOT_WORKERS[:2]])
        worker.post("/shifts", json=build_shift_body(OPEN_LUNCH))
        assert worker.get("/shifts/me").json() == []

    def test_can_submit_after_raising_capacity(self, app, worker, manager):
        """上限を増やすと提出できる。"""

        fill_slot(app, OPEN_LUNCH, [OTHER_WORKER, *FULL_SLOT_WORKERS[:2]])
        manager.patch(f"/admin/slots/{OPEN_LUNCH}", json={"capacity": 4})
        assert worker.post("/shifts", json=build_shift_body(OPEN_LUNCH)).status_code == 201

    def test_can_submit_after_cancellation_frees_slot(self, app, worker):
        """キャンセルされて空くと、提出できる。"""

        fill_slot(app, OPEN_LUNCH, [OTHER_WORKER, *FULL_SLOT_WORKERS[:2]])
        with login_client(app, OTHER_WORKER) as other:
            shift_id = other.get("/shifts/me").json()[0]["id"]
            assert other.delete(f"/shifts/{shift_id}").status_code == 204
        assert worker.post("/shifts", json=build_shift_body(OPEN_LUNCH)).status_code == 201


class TestConcurrency:
    def test_concurrent_submits_do_not_exceed_capacity(self, app):
        """同時に押されても、上限人数を超えて確定しない。"""

        # ブロック: 6人が同時に、上限3人の枠へ提出する準備をする
        emails = [OTHER_WORKER, WORKER, *FULL_SLOT_WORKERS, MANAGER]
        clients = [login_client(app, email) for email in emails]
        barrier = threading.Barrier(len(clients))
        status_codes: list[int] = []
        lock = threading.Lock()

        def submit(client: TestClient) -> None:
            """全員がそろってから提出し、応答のステータスを記録する。"""

            barrier.wait()
            response = client.post("/shifts", json=build_shift_body(OPEN_LUNCH))
            with lock:
                status_codes.append(response.status_code)

        # ブロック: 同時に提出させ、全員の終了を待つ
        threads = [threading.Thread(target=submit, args=(client,)) for client in clients]
        for thread in threads:
            thread.start()
        for thread in threads:
            thread.join()
        for client in clients:
            client.close()

        # ブロック: ちょうど3人だけ確定し、残り3人は slot_full になる
        assert sorted(status_codes) == [201, 201, 201, 409, 409, 409]
        with login_client(app, MANAGER) as manager:
            slots = manager.get("/slots", params={"month": "2026-11"}).json()
        target = next(slot for slot in slots if slot["slot_key"] == OPEN_LUNCH)
        assert target["confirmed_count"] == 3


class TestUpdateAndCancel:
    def test_can_update_time_and_note_before_deadline(self, worker):
        """期限前なら時間と備考を変更できる。"""

        shift_id = worker.post("/shifts", json=build_shift_body(OPEN_LUNCH)).json()["id"]
        response = worker.patch(
            f"/shifts/{shift_id}", json={"start_time": "12:00", "end_time": "14:00", "note": "変更"}
        )
        assert response.status_code == 200
        assert (response.json()["start_time"], response.json()["end_time"], response.json()["note"]) == (
            "12:00",
            "14:00",
            "変更",
        )

    def test_update_end_not_after_start_is_422(self, worker):
        """変更の終了が開始以前なら422。"""

        shift_id = worker.post("/shifts", json=build_shift_body(OPEN_LUNCH)).json()["id"]
        response = worker.patch(f"/shifts/{shift_id}", json={"start_time": "14:00", "end_time": "12:00"})
        assert response.status_code == 422

    def test_update_and_cancel_after_deadline_are_409(self, worker, clock):
        """期限を過ぎると変更もキャンセルも409。"""

        shift_id = worker.post("/shifts", json=build_shift_body(OPEN_LUNCH)).json()["id"]
        # ランチの期限は 11-25 0:00。その1秒後
        clock.now = datetime(2026, 11, 25, 0, 0, 1, tzinfo=JST)

        patch = worker.patch(f"/shifts/{shift_id}", json={"start_time": "12:00", "end_time": "14:00"})
        delete = worker.delete(f"/shifts/{shift_id}")

        assert patch.status_code == delete.status_code == 409
        assert patch.json()["code"] == delete.json()["code"] == "deadline_passed"
        assert len(worker.get("/shifts/me").json()) == 1

    def test_can_update_just_before_deadline(self, worker, clock):
        """期限ちょうどの直前なら変更できる。"""

        shift_id = worker.post("/shifts", json=build_shift_body(OPEN_LUNCH)).json()["id"]
        clock.now = datetime(2026, 11, 25, 0, 0, 0, tzinfo=JST) - timedelta(microseconds=1)
        assert worker.patch(f"/shifts/{shift_id}", json={"start_time": "12:00", "end_time": "14:00"}).status_code == 200

    def test_cancel_removes_shift(self, worker):
        """キャンセルするとシフトが消える。"""

        shift_id = worker.post("/shifts", json=build_shift_body(OPEN_LUNCH)).json()["id"]
        assert worker.delete(f"/shifts/{shift_id}").status_code == 204
        assert worker.get("/shifts/me").json() == []

    def test_others_shift_update_and_cancel_are_404(self, worker, other_worker):
        """他人のシフトは変更もキャンセルもできず、存在しない扱いの404。"""

        shift_id = other_worker.post("/shifts", json=build_shift_body(OPEN_LUNCH)).json()["id"]

        patch = worker.patch(f"/shifts/{shift_id}", json={"start_time": "12:00", "end_time": "14:00"})
        delete = worker.delete(f"/shifts/{shift_id}")

        assert patch.status_code == delete.status_code == 404
        assert len(other_worker.get("/shifts/me").json()) == 1

    def test_missing_shift_is_404(self, worker):
        """存在しないシフトは404。"""

        assert worker.delete("/shifts/99999").status_code == 404
        assert worker.patch("/shifts/99999", json={"start_time": "12:00", "end_time": "14:00"}).status_code == 404


class TestSlots:
    def test_month_returns_all_slots_with_count_and_reason(self, app, worker):
        """月の全枠を返し、残枠と押せない理由を含む。"""

        fill_slot(app, OPEN_LUNCH, [OTHER_WORKER])
        slots = worker.get("/slots", params={"month": "2026-11"}).json()

        assert len(slots) == 30 * 2
        by_key = {slot["slot_key"]: slot for slot in slots}
        assert by_key[OPEN_LUNCH] == {
            "slot_key": OPEN_LUNCH,
            "date": "2026-11-25",
            "kind": "lunch",
            "capacity": 3,
            "confirmed_count": 1,
            "blocked_reason": None,
        }
        assert by_key["2026-11-29-lunch"]["blocked_reason"] == "sunday"
        assert by_key["2026-11-24-lunch"]["blocked_reason"] == "after_deadline"
        assert by_key["2026-11-24-dinner"]["blocked_reason"] is None
        assert by_key["2026-11-10-lunch"]["blocked_reason"] == "after_deadline"

    def test_full_slot_reason_is_full(self, app, worker):
        """満員の枠は、fullと返す。"""

        fill_slot(app, OPEN_LUNCH, [OTHER_WORKER, *FULL_SLOT_WORKERS[:2]])
        slots = {slot["slot_key"]: slot for slot in worker.get("/slots", params={"month": "2026-11"}).json()}
        assert slots[OPEN_LUNCH]["blocked_reason"] == "full"
        assert slots[OPEN_LUNCH]["confirmed_count"] == 3

    def test_capacity_change_and_closed_day_are_reflected(self, worker, manager):
        """上限の変更と営業しない日が反映される。"""

        manager.patch(f"/admin/slots/{OPEN_DINNER}", json={"capacity": 5})
        manager.post("/admin/closed-days", json={"date": "2026-11-26", "reason": "臨時休業"})
        slots = {slot["slot_key"]: slot for slot in worker.get("/slots", params={"month": "2026-11"}).json()}
        assert slots[OPEN_DINNER]["capacity"] == 5
        assert slots["2026-11-26-lunch"]["blocked_reason"] == "closed_day"

    def test_leap_year_february_has_29_days(self, worker):
        """うるう年の2月は29日まである。"""

        assert len(worker.get("/slots", params={"month": "2028-02"}).json()) == 29 * 2
        assert len(worker.get("/slots", params={"month": "2026-02"}).json()) == 28 * 2

    @pytest.mark.parametrize("bad_month", ["2026-13", "2026-00", "2026-1", "202611", "abc"])
    def test_invalid_month_format_is_422(self, worker, bad_month):
        """月の形式が正しくなければ422。"""

        assert worker.get("/slots", params={"month": bad_month}).status_code == 422

    def test_not_logged_in_is_401(self, client):
        """未ログインは401。"""

        assert client.get("/slots", params={"month": "2026-11"}).status_code == 401


class TestSchedule:
    def test_week_returns_monday_to_saturday_with_rosters(self, app, worker):
        """月曜から土曜の6日分を、枠ごとの名簿つきで返す。"""

        fill_slot(app, OPEN_LUNCH, [OTHER_WORKER])
        worker.post("/shifts", json=build_shift_body(OPEN_DINNER, ShiftChange("17:00", "22:00", "")))

        days = worker.get("/schedule", params={"week": "2026-11-26"}).json()

        assert [day["date"] for day in days] == [
            "2026-11-23",
            "2026-11-24",
            "2026-11-25",
            "2026-11-26",
            "2026-11-27",
            "2026-11-28",
        ]
        wednesday = days[2]
        assert [shift["user_email"] for shift in wednesday["lunch"]] == [OTHER_WORKER]
        assert [shift["user_name"] for shift in wednesday["dinner"]] == ["田中 太郎"]
        assert days[0]["lunch"] == days[0]["dinner"] == []

    def test_sunday_maps_to_week_of_previous_monday(self, worker):
        """日曜を指定すると、その直前の月曜の週になる。"""

        days = worker.get("/schedule", params={"week": "2026-11-29"}).json()
        assert days[0]["date"] == "2026-11-23"
        assert days[5]["date"] == "2026-11-28"

    def test_excludes_other_weeks(self, app, worker):
        """他の週のシフトは含まない。"""

        fill_slot(app, OPEN_LUNCH, [OTHER_WORKER])
        days = worker.get("/schedule", params={"week": "2026-12-02"}).json()
        assert all(day["lunch"] == [] and day["dinner"] == [] for day in days)

    def test_invalid_date_format_is_422(self, worker):
        """日付の形式が正しくなければ422。"""

        assert worker.get("/schedule", params={"week": "not-a-date"}).status_code == 422


class TestIncome:
    def test_returns_count_and_total_hours(self, worker):
        """確定シフトの件数と合計時間を返す。"""

        worker.post("/shifts", json=build_shift_body(OPEN_LUNCH))
        worker.post("/shifts", json=build_shift_body(OPEN_DINNER, ShiftChange("17:00", "21:30", "")))
        assert worker.get("/income").json() == {"shift_count": 2, "total_hours": 8.5}

    def test_zero_without_shifts(self, worker):
        """シフトが無ければ0。"""

        assert worker.get("/income").json() == {"shift_count": 0, "total_hours": 0}

    def test_excludes_others_shifts(self, worker, other_worker):
        """他人のシフトは含まない。"""

        other_worker.post("/shifts", json=build_shift_body(OPEN_LUNCH))
        assert worker.get("/income").json()["shift_count"] == 0

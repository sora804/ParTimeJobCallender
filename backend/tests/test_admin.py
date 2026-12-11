"""管理APIのテスト（枠の人数、シフトの取消・手動追加、許可リスト、営業しない日）と、起動時の初期登録。"""

from datetime import datetime

import pytest
from fastapi.testclient import TestClient

from app.config import Settings
from app.domain.rules import JST
from app.infrastructure.database import connect
from app.main import create_app
from tests.conftest import MANAGER, OTHER_WORKER, WORKER, build_shift_body

OPEN_LUNCH = "2026-11-25-lunch"
FULL_SLOT_WORKERS = ["suzuki.misaki@gmail.com", "takahashi.ken@gmail.com", "ito.sakura@gmail.com"]


class TestSlotCapacity:
    def test_can_change_capacity(self, manager):
        """上限人数を変更できる。"""

        response = manager.patch(f"/admin/slots/{OPEN_LUNCH}", json={"capacity": 5})
        assert response.status_code == 200
        assert response.json() == {"slot_key": OPEN_LUNCH, "capacity": 5}

    def test_cannot_set_below_confirmed(self, manager, worker, other_worker):
        """確定済み人数未満にはできない。"""

        worker.post("/shifts", json=build_shift_body(OPEN_LUNCH))
        other_worker.post("/shifts", json=build_shift_body(OPEN_LUNCH))

        response = manager.patch(f"/admin/slots/{OPEN_LUNCH}", json={"capacity": 1})

        assert response.status_code == 409
        assert response.json()["code"] == "capacity_below_confirmed"
        assert "2人" in response.json()["message"]

    def test_can_lower_to_exactly_confirmed(self, manager, worker, other_worker):
        """確定済み人数ちょうどまでは下げられる。"""

        worker.post("/shifts", json=build_shift_body(OPEN_LUNCH))
        other_worker.post("/shifts", json=build_shift_body(OPEN_LUNCH))
        assert manager.patch(f"/admin/slots/{OPEN_LUNCH}", json={"capacity": 2}).status_code == 200

    def test_can_set_zero_to_stop_accepting(self, manager, worker):
        """0にできる、受付を止める使い方。"""

        manager.patch(f"/admin/slots/{OPEN_LUNCH}", json={"capacity": 0})
        response = worker.post("/shifts", json=build_shift_body(OPEN_LUNCH))
        assert response.json()["code"] == "slot_full"

    @pytest.mark.parametrize("bad_capacity", [-1, 2.5, "abc", None])
    def test_negative_decimal_or_text_is_422(self, manager, bad_capacity):
        """負数、小数、文字は422。"""

        assert manager.patch(f"/admin/slots/{OPEN_LUNCH}", json={"capacity": bad_capacity}).status_code == 422

    def test_invalid_slot_key_is_422(self, manager):
        """枠のキーの形式が正しくなければ422。"""

        response = manager.patch("/admin/slots/not-a-slot", json={"capacity": 3})
        assert response.status_code == 422
        assert response.json()["code"] == "invalid_slot_key"


class TestAdminShifts:
    def test_can_list_all_shifts(self, manager, worker, other_worker):
        """全員のシフトを一覧できる。"""

        worker.post("/shifts", json=build_shift_body(OPEN_LUNCH))
        other_worker.post("/shifts", json=build_shift_body(OPEN_LUNCH))
        emails = {shift["user_email"] for shift in manager.get("/admin/shifts").json()}
        assert emails == {WORKER, OTHER_WORKER}

    def test_cancel_removes_shift(self, manager, worker):
        """取り消すと消える。"""

        shift_id = worker.post("/shifts", json=build_shift_body(OPEN_LUNCH)).json()["id"]
        assert manager.delete(f"/admin/shifts/{shift_id}").status_code == 204
        assert worker.get("/shifts/me").json() == []

    def test_can_cancel_after_deadline(self, manager, worker, clock):
        """提出期限後でも取り消せる。"""

        shift_id = worker.post("/shifts", json=build_shift_body(OPEN_LUNCH)).json()["id"]
        clock.now = datetime(2026, 11, 25, 9, 0, tzinfo=JST)
        assert manager.delete(f"/admin/shifts/{shift_id}").status_code == 204

    def test_cancel_missing_shift_is_404(self, manager):
        """存在しないシフトの取消は404。"""

        assert manager.delete("/admin/shifts/99999").status_code == 404

    def test_can_add_manually(self, manager, worker):
        """手動追加できる。"""

        response = manager.post("/admin/shifts", json={**build_shift_body(OPEN_LUNCH), "user_email": WORKER})
        assert response.status_code == 201
        assert response.json()["user_email"] == WORKER
        assert len(worker.get("/shifts/me").json()) == 1

    def test_email_is_case_insensitive(self, manager):
        """メールは大文字小文字を区別しない。"""

        response = manager.post(
            "/admin/shifts", json={**build_shift_body(OPEN_LUNCH), "user_email": "TANAKA.taro@Gmail.com"}
        )
        assert response.status_code == 201

    def test_can_add_after_deadline(self, manager):
        """提出期限後の枠にも手動追加できる。"""

        response = manager.post("/admin/shifts", json={**build_shift_body("2026-11-24-lunch"), "user_email": WORKER})
        assert response.status_code == 201

    def test_cannot_add_to_full_slot(self, app, manager):
        """満員の枠には手動追加できない。"""

        for email in [OTHER_WORKER, *FULL_SLOT_WORKERS[:2]]:
            assert (
                manager.post("/admin/shifts", json={**build_shift_body(OPEN_LUNCH), "user_email": email}).status_code
                == 201
            )
        response = manager.post("/admin/shifts", json={**build_shift_body(OPEN_LUNCH), "user_email": WORKER})
        assert response.status_code == 409
        assert response.json()["code"] == "slot_full"

    def test_cannot_add_on_sunday_or_closed_day(self, manager):
        """日曜と営業しない日には手動追加できない。"""

        sunday_response = manager.post(
            "/admin/shifts", json={**build_shift_body("2026-11-29-lunch"), "user_email": WORKER}
        )
        assert sunday_response.status_code == 409
        assert sunday_response.json()["reason"] == "sunday"

    def test_duplicate_add_is_409(self, manager):
        """二重の手動追加は409。"""

        body = {**build_shift_body(OPEN_LUNCH), "user_email": WORKER}
        manager.post("/admin/shifts", json=body)
        assert manager.post("/admin/shifts", json=body).status_code == 409

    def test_unlisted_user_is_404(self, manager):
        """許可リストにいない人は404。"""

        response = manager.post(
            "/admin/shifts", json={**build_shift_body(OPEN_LUNCH), "user_email": "stranger@gmail.com"}
        )
        assert response.status_code == 404
        assert response.json()["code"] == "user_not_found"


class TestAdminUsers:
    def test_added_user_appears_in_list(self, manager):
        """追加でき、一覧に出る。"""

        response = manager.post("/admin/users", json={"email": "New.User@Gmail.com", "name": "新人", "role": "worker"})
        assert response.status_code == 201
        assert response.json() == {"email": "new.user@gmail.com", "name": "新人", "role": "worker", "active": True}
        assert "new.user@gmail.com" in [user["email"] for user in manager.get("/admin/users").json()]

    @pytest.mark.parametrize("bad_email", ["x@example.com", "x@gmail.co", "@gmail.com", "gmail.com", ""])
    def test_non_gmail_is_422(self, manager, bad_email):
        """gmail以外は422。"""

        response = manager.post("/admin/users", json={"email": bad_email, "name": "X", "role": "worker"})
        assert response.status_code == 422

    def test_registered_email_with_different_case_is_409(self, manager):
        """登録済みのメールは大文字違いでも409。"""

        response = manager.post("/admin/users", json={"email": "SATO.JIRO@gmail.com", "name": "重複", "role": "worker"})
        assert response.status_code == 409
        assert response.json()["code"] == "user_exists"

    @pytest.mark.parametrize("bad_role", ["admin", "", "WORKER"])
    def test_role_must_be_worker_or_manager(self, manager, bad_role):
        """ロールは worker か manager だけ。"""

        response = manager.post("/admin/users", json={"email": "x@gmail.com", "name": "X", "role": bad_role})
        assert response.status_code == 422

    def test_empty_name_is_422(self, manager):
        """名前が空なら422。"""

        assert (
            manager.post("/admin/users", json={"email": "x@gmail.com", "name": "", "role": "worker"}).status_code == 422
        )

    def test_delete_user_removes_their_shifts(self, manager, worker, other_worker):
        """削除すると、その人のシフトも消える。"""

        worker.post("/shifts", json=build_shift_body(OPEN_LUNCH))
        assert manager.delete(f"/admin/users/{WORKER}").status_code == 204
        emails = [shift["user_email"] for shift in manager.get("/admin/shifts").json()]
        assert WORKER not in emails

    def test_cannot_delete_self(self, manager):
        """自分自身（店長・管理人）は削除できない。"""

        response = manager.delete(f"/admin/users/{MANAGER}")
        assert response.status_code == 409
        assert response.json()["code"] == "cannot_delete_manager"

    def test_cannot_delete_other_manager(self, manager):
        """他の店長・管理人も削除できず、一覧に残る。"""

        manager.post("/admin/users", json={"email": "boss2@gmail.com", "name": "副店長", "role": "manager"})
        response = manager.delete("/admin/users/boss2@gmail.com")
        assert response.status_code == 409
        assert response.json()["code"] == "cannot_delete_manager"
        assert "boss2@gmail.com" in [user["email"] for user in manager.get("/admin/users").json()]

    def test_delete_missing_user_is_404(self, manager):
        """存在しない利用者の削除は404。"""

        assert manager.delete("/admin/users/nobody@gmail.com").status_code == 404

    def test_added_user_can_log_in_immediately(self, app, manager):
        """追加した人は、すぐログインできる。"""

        manager.post("/admin/users", json={"email": "new@gmail.com", "name": "新人", "role": "worker"})
        with TestClient(app) as client:
            assert client.post("/auth/dev-login", json={"email": "new@gmail.com"}).status_code == 200


class TestClosedDays:
    def test_add_list_and_delete(self, manager):
        """追加して一覧に出て、削除できる。"""

        response = manager.post("/admin/closed-days", json={"date": "2026-12-31", "reason": "年末休業"})
        assert response.status_code == 201
        assert response.json() == {"date": "2026-12-31", "reason": "年末休業"}
        assert manager.get("/admin/closed-days").json() == [{"date": "2026-12-31", "reason": "年末休業"}]

        assert manager.delete("/admin/closed-days/2026-12-31").status_code == 204
        assert manager.get("/admin/closed-days").json() == []

    def test_returned_in_date_order(self, manager):
        """日付順に返す。"""

        manager.post("/admin/closed-days", json={"date": "2026-12-31", "reason": ""})
        manager.post("/admin/closed-days", json={"date": "2026-12-01", "reason": ""})
        assert [day["date"] for day in manager.get("/admin/closed-days").json()] == ["2026-12-01", "2026-12-31"]

    def test_same_date_is_409(self, manager):
        """同じ日は409。"""

        manager.post("/admin/closed-days", json={"date": "2026-12-31", "reason": "a"})
        response = manager.post("/admin/closed-days", json={"date": "2026-12-31", "reason": "b"})
        assert response.status_code == 409

    @pytest.mark.parametrize("bad_date", ["", "2026-13-01", "2026-02-30", "abc"])
    def test_invalid_date_is_422(self, manager, bad_date):
        """日付が正しくなければ422。"""

        assert manager.post("/admin/closed-days", json={"date": bad_date, "reason": ""}).status_code == 422

    def test_delete_unset_date_is_404(self, manager):
        """設定していない日の削除は404。"""

        assert manager.delete("/admin/closed-days/2026-12-31").status_code == 404

    def test_closed_day_blocks_submit_until_deleted(self, manager, worker):
        """追加すると、その日は提出できなくなり、削除すると戻る。"""

        manager.post("/admin/closed-days", json={"date": "2026-11-25", "reason": "臨時休業"})
        assert worker.post("/shifts", json=build_shift_body(OPEN_LUNCH)).status_code == 409

        manager.delete("/admin/closed-days/2026-11-25")
        assert worker.post("/shifts", json=build_shift_body(OPEN_LUNCH)).status_code == 201


class TestStartupSeed:
    def test_first_manager_is_registered_from_env(self, database_url):
        """最初の管理者を環境設定から登録できる。"""

        settings = Settings(
            database_url=database_url,
            cookie_secure=False,
            dev_login_enabled=True,
            initial_admin_email="Owner@Gmail.com".lower(),
        )
        with TestClient(create_app(settings)) as client:
            response = client.post("/auth/dev-login", json={"email": "owner@gmail.com"})
            assert response.status_code == 200
            assert response.json()["role"] == "manager"

    def test_no_users_without_dev_seed(self, database_url):
        """開発用データを入れなければ、利用者は空。"""

        settings = Settings(database_url=database_url, dev_login_enabled=True)
        create_app(settings)
        connection = connect(settings.database_url)
        count = connection.execute("SELECT COUNT(*) AS total FROM users").fetchone()["total"]
        connection.close()
        assert count == 0

    def test_restart_does_not_overwrite_existing_users(self, database_url):
        """再起動しても既存の利用者を上書きしない。"""

        settings = Settings(database_url=database_url, seed_dev_data=True)
        create_app(settings)
        connection = connect(settings.database_url)
        connection.execute("UPDATE users SET role = 'manager' WHERE email = %s", (WORKER,))
        connection.close()

        create_app(settings)

        connection = connect(settings.database_url)
        role = connection.execute("SELECT role FROM users WHERE email = %s", (WORKER,)).fetchone()["role"]
        connection.close()
        assert role == "manager"


class TestErrorFormat:
    def test_validation_error_returns_code_message_and_details(self, worker):
        """入力エラーは、codeとmessageと項目別の説明を返す。"""

        response = worker.post("/shifts", json={"slot_key": "x", "start_time": "99:99", "end_time": "15:00"})
        body = response.json()
        assert response.status_code == 422
        assert body["code"] == "invalid_request"
        assert {error["field"] for error in body["errors"]} >= {"slot_key", "start_time"}

    def test_domain_error_returns_code_and_message(self, client):
        """業務エラーは、codeとmessageを返す。"""

        assert client.get("/auth/me").json() == {"code": "not_logged_in", "message": "ログインしてください"}

"""管理APIのテスト（枠の人数、シフトの取消・手動追加、許可リスト、営業しない日）と、起動時の初期登録。"""

from datetime import datetime

import pytest
from fastapi.testclient import TestClient

from app.config import Settings
from app.domain.rules import JST
from app.infrastructure.database import connect
from app.main import create_app
from tests.conftest import MANAGER, OTHER_WORKER, WORKER, shift_body

OPEN_LUNCH = "2026-11-25-lunch"
FULL_SLOT_WORKERS = ["suzuki.misaki@gmail.com", "takahashi.ken@gmail.com", "ito.sakura@gmail.com"]


class TestSlotCapacity:
    def test_上限人数を変更できる(self, manager):
        response = manager.patch(f"/admin/slots/{OPEN_LUNCH}", json={"capacity": 5})
        assert response.status_code == 200
        assert response.json() == {"slot_key": OPEN_LUNCH, "capacity": 5}

    def test_確定済み人数未満にはできない(self, manager, worker, other_worker):
        worker.post("/shifts", json=shift_body(OPEN_LUNCH))
        other_worker.post("/shifts", json=shift_body(OPEN_LUNCH))

        response = manager.patch(f"/admin/slots/{OPEN_LUNCH}", json={"capacity": 1})

        assert response.status_code == 409
        assert response.json()["code"] == "capacity_below_confirmed"
        assert "2人" in response.json()["message"]

    def test_確定済み人数ちょうどまでは下げられる(self, manager, worker, other_worker):
        worker.post("/shifts", json=shift_body(OPEN_LUNCH))
        other_worker.post("/shifts", json=shift_body(OPEN_LUNCH))
        assert manager.patch(f"/admin/slots/{OPEN_LUNCH}", json={"capacity": 2}).status_code == 200

    def test_0にできる_受付を止める使い方(self, manager, worker):
        manager.patch(f"/admin/slots/{OPEN_LUNCH}", json={"capacity": 0})
        response = worker.post("/shifts", json=shift_body(OPEN_LUNCH))
        assert response.json()["code"] == "slot_full"

    @pytest.mark.parametrize("bad_capacity", [-1, 2.5, "abc", None])
    def test_負数_小数_文字は422(self, manager, bad_capacity):
        assert manager.patch(f"/admin/slots/{OPEN_LUNCH}", json={"capacity": bad_capacity}).status_code == 422

    def test_枠のキーの形式が正しくなければ422(self, manager):
        response = manager.patch("/admin/slots/not-a-slot", json={"capacity": 3})
        assert response.status_code == 422
        assert response.json()["code"] == "invalid_slot_key"


class TestAdminShifts:
    def test_全員のシフトを一覧できる(self, manager, worker, other_worker):
        worker.post("/shifts", json=shift_body(OPEN_LUNCH))
        other_worker.post("/shifts", json=shift_body(OPEN_LUNCH))
        emails = {shift["user_email"] for shift in manager.get("/admin/shifts").json()}
        assert emails == {WORKER, OTHER_WORKER}

    def test_取り消すと消える(self, manager, worker):
        shift_id = worker.post("/shifts", json=shift_body(OPEN_LUNCH)).json()["id"]
        assert manager.delete(f"/admin/shifts/{shift_id}").status_code == 204
        assert worker.get("/shifts/me").json() == []

    def test_提出期限後でも取り消せる(self, manager, worker, clock):
        shift_id = worker.post("/shifts", json=shift_body(OPEN_LUNCH)).json()["id"]
        clock.now = datetime(2026, 11, 25, 9, 0, tzinfo=JST)
        assert manager.delete(f"/admin/shifts/{shift_id}").status_code == 204

    def test_存在しないシフトの取消は404(self, manager):
        assert manager.delete("/admin/shifts/99999").status_code == 404

    def test_手動追加できる(self, manager, worker):
        response = manager.post("/admin/shifts", json={**shift_body(OPEN_LUNCH), "user_email": WORKER})
        assert response.status_code == 201
        assert response.json()["user_email"] == WORKER
        assert len(worker.get("/shifts/me").json()) == 1

    def test_メールは大文字小文字を区別しない(self, manager):
        response = manager.post("/admin/shifts", json={**shift_body(OPEN_LUNCH), "user_email": "TANAKA.taro@Gmail.com"})
        assert response.status_code == 201

    def test_提出期限後の枠にも手動追加できる(self, manager):
        response = manager.post("/admin/shifts", json={**shift_body("2026-11-24-lunch"), "user_email": WORKER})
        assert response.status_code == 201

    def test_満員の枠には手動追加できない(self, app, manager):
        for email in [OTHER_WORKER, *FULL_SLOT_WORKERS[:2]]:
            assert (
                manager.post("/admin/shifts", json={**shift_body(OPEN_LUNCH), "user_email": email}).status_code == 201
            )
        response = manager.post("/admin/shifts", json={**shift_body(OPEN_LUNCH), "user_email": WORKER})
        assert response.status_code == 409
        assert response.json()["code"] == "slot_full"

    def test_日曜と営業しない日には手動追加できない(self, manager):
        sunday = manager.post("/admin/shifts", json={**shift_body("2026-11-29-lunch"), "user_email": WORKER})
        assert sunday.status_code == 409
        assert sunday.json()["reason"] == "sunday"

    def test_二重の手動追加は409(self, manager):
        body = {**shift_body(OPEN_LUNCH), "user_email": WORKER}
        manager.post("/admin/shifts", json=body)
        assert manager.post("/admin/shifts", json=body).status_code == 409

    def test_許可リストにいない人は404(self, manager):
        response = manager.post("/admin/shifts", json={**shift_body(OPEN_LUNCH), "user_email": "stranger@gmail.com"})
        assert response.status_code == 404
        assert response.json()["code"] == "user_not_found"


class TestAdminUsers:
    def test_追加でき_一覧に出る(self, manager):
        response = manager.post("/admin/users", json={"email": "New.User@Gmail.com", "name": "新人", "role": "worker"})
        assert response.status_code == 201
        assert response.json() == {"email": "new.user@gmail.com", "name": "新人", "role": "worker", "active": True}
        assert "new.user@gmail.com" in [user["email"] for user in manager.get("/admin/users").json()]

    @pytest.mark.parametrize("bad_email", ["x@example.com", "x@gmail.co", "@gmail.com", "gmail.com", ""])
    def test_gmail以外は422(self, manager, bad_email):
        response = manager.post("/admin/users", json={"email": bad_email, "name": "X", "role": "worker"})
        assert response.status_code == 422

    def test_登録済みのメールは大文字違いでも409(self, manager):
        response = manager.post("/admin/users", json={"email": "SATO.JIRO@gmail.com", "name": "重複", "role": "worker"})
        assert response.status_code == 409
        assert response.json()["code"] == "user_exists"

    @pytest.mark.parametrize("bad_role", ["admin", "", "WORKER"])
    def test_ロールは_worker_manager_だけ(self, manager, bad_role):
        response = manager.post("/admin/users", json={"email": "x@gmail.com", "name": "X", "role": bad_role})
        assert response.status_code == 422

    def test_名前が空なら422(self, manager):
        assert (
            manager.post("/admin/users", json={"email": "x@gmail.com", "name": "", "role": "worker"}).status_code == 422
        )

    def test_削除すると_その人のシフトも消える(self, manager, worker, other_worker):
        worker.post("/shifts", json=shift_body(OPEN_LUNCH))
        assert manager.delete(f"/admin/users/{WORKER}").status_code == 204
        emails = [shift["user_email"] for shift in manager.get("/admin/shifts").json()]
        assert WORKER not in emails

    def test_自分自身は削除できない(self, manager):
        response = manager.delete(f"/admin/users/{MANAGER}")
        assert response.status_code == 409
        assert response.json()["code"] == "cannot_delete_self"

    def test_存在しない利用者の削除は404(self, manager):
        assert manager.delete("/admin/users/nobody@gmail.com").status_code == 404

    def test_追加した人は_すぐログインできる(self, app, manager):
        manager.post("/admin/users", json={"email": "new@gmail.com", "name": "新人", "role": "worker"})
        with TestClient(app) as client:
            assert client.post("/auth/dev-login", json={"email": "new@gmail.com"}).status_code == 200


class TestClosedDays:
    def test_追加して一覧に出て_削除できる(self, manager):
        response = manager.post("/admin/closed-days", json={"date": "2026-12-31", "reason": "年末休業"})
        assert response.status_code == 201
        assert response.json() == {"date": "2026-12-31", "reason": "年末休業"}
        assert manager.get("/admin/closed-days").json() == [{"date": "2026-12-31", "reason": "年末休業"}]

        assert manager.delete("/admin/closed-days/2026-12-31").status_code == 204
        assert manager.get("/admin/closed-days").json() == []

    def test_日付順に返す(self, manager):
        manager.post("/admin/closed-days", json={"date": "2026-12-31", "reason": ""})
        manager.post("/admin/closed-days", json={"date": "2026-12-01", "reason": ""})
        assert [day["date"] for day in manager.get("/admin/closed-days").json()] == ["2026-12-01", "2026-12-31"]

    def test_同じ日は409(self, manager):
        manager.post("/admin/closed-days", json={"date": "2026-12-31", "reason": "a"})
        response = manager.post("/admin/closed-days", json={"date": "2026-12-31", "reason": "b"})
        assert response.status_code == 409

    @pytest.mark.parametrize("bad_date", ["", "2026-13-01", "2026-02-30", "abc"])
    def test_日付が正しくなければ422(self, manager, bad_date):
        assert manager.post("/admin/closed-days", json={"date": bad_date, "reason": ""}).status_code == 422

    def test_設定していない日の削除は404(self, manager):
        assert manager.delete("/admin/closed-days/2026-12-31").status_code == 404

    def test_追加すると_その日は提出できなくなり_削除すると戻る(self, manager, worker):
        manager.post("/admin/closed-days", json={"date": "2026-11-25", "reason": "臨時休業"})
        assert worker.post("/shifts", json=shift_body(OPEN_LUNCH)).status_code == 409

        manager.delete("/admin/closed-days/2026-11-25")
        assert worker.post("/shifts", json=shift_body(OPEN_LUNCH)).status_code == 201


class TestStartupSeed:
    def test_最初の管理者を環境設定から登録できる(self, tmp_path):
        settings = Settings(
            db_path=str(tmp_path / "seed.db"),
            cookie_secure=False,
            dev_login_enabled=True,
            initial_admin_email="Owner@Gmail.com".lower(),
        )
        with TestClient(create_app(settings)) as client:
            response = client.post("/auth/dev-login", json={"email": "owner@gmail.com"})
            assert response.status_code == 200
            assert response.json()["role"] == "manager"

    def test_開発用データを入れなければ_利用者は空(self, tmp_path):
        settings = Settings(db_path=str(tmp_path / "empty.db"), dev_login_enabled=True)
        create_app(settings)
        connection = connect(settings.db_path)
        count = connection.execute("SELECT COUNT(*) AS total FROM users").fetchone()["total"]
        connection.close()
        assert count == 0

    def test_再起動しても既存の利用者を上書きしない(self, tmp_path):
        settings = Settings(db_path=str(tmp_path / "again.db"), seed_dev_data=True)
        create_app(settings)
        connection = connect(settings.db_path)
        connection.execute("UPDATE users SET role = 'manager' WHERE email = ?", (WORKER,))
        connection.close()

        create_app(settings)

        connection = connect(settings.db_path)
        role = connection.execute("SELECT role FROM users WHERE email = ?", (WORKER,)).fetchone()["role"]
        connection.close()
        assert role == "manager"


class TestErrorFormat:
    def test_入力エラーは_codeとmessageと項目別の説明を返す(self, worker):
        response = worker.post("/shifts", json={"slot_key": "x", "start_time": "99:99", "end_time": "15:00"})
        body = response.json()
        assert response.status_code == 422
        assert body["code"] == "invalid_request"
        assert {error["field"] for error in body["errors"]} >= {"slot_key", "start_time"}

    def test_業務エラーは_codeとmessageを返す(self, client):
        assert client.get("/auth/me").json() == {"code": "not_logged_in", "message": "ログインしてください"}

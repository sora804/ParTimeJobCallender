"""サービス層の単体テスト（HTTPを通さず、関数を直接呼ぶ）。

APIのテスト（tests/test_*.py）は、HTTP→サービス→DBを通しで確認している。
ここでは、サービスがHTTPなしで使えること（層が分かれていること）と、細かい分岐を確認する。
"""

from datetime import date, datetime, timedelta
from pathlib import Path

import pytest

from app.domain.errors import DomainError
from app.domain.rules import JST
from app.infrastructure.database import Connection, connect, init_db
from app.repositories import users as user_repository
from app.services import (
    auth_service,
    closed_day_service,
    schedule_service,
    shift_service,
    slot_service,
    user_service,
)

NOW = datetime(2026, 11, 24, 10, 0, tzinfo=JST)
LUNCH = "2026-11-25-lunch"


@pytest.fixture
def connection(tmp_path: Path):
    db_path = str(tmp_path / "service.db")
    init_db(db_path)
    conn = connect(db_path)
    user_service.seed_users(
        conn,
        [
            ("a@gmail.com", "A", "worker"),
            ("b@gmail.com", "B", "worker"),
            ("c@gmail.com", "C", "worker"),
            ("d@gmail.com", "D", "worker"),
            ("boss@gmail.com", "店長", "manager"),
        ],
    )
    yield conn
    conn.close()


def submit(connection: Connection, email: str, slot_key: str = LUNCH, start: str = "11:00", end: str = "15:00") -> dict:
    """提出を簡単に呼ぶ関数。
    connection: Connection DB接続。
    email: str 提出する人。
    slot_key: str 枠のキー。
    start: str 開始 "HH:MM"。
    end: str 終了 "HH:MM"。
    戻り値: dict 確定したシフト。
    """
    return shift_service.submit_shift(connection, NOW, email, slot_key, start, end, "")


class TestShiftService:
    def test_提出するとシフトが返り_一覧に出る(self, connection):
        shift = submit(connection, "a@gmail.com")
        assert shift["user_name"] == "A"
        assert [s["id"] for s in shift_service.list_my_shifts(connection, "a@gmail.com")] == [shift["id"]]

    def test_押下時刻は_引数のnowのミリ秒で記録される(self, connection):
        shift = submit(connection, "a@gmail.com")
        assert shift["submitted_at_ms"] == int(NOW.timestamp() * 1000)

    def test_満員なら_slot_fullで_別の空き枠を返す(self, connection):
        for email in ["a@gmail.com", "b@gmail.com", "c@gmail.com"]:
            submit(connection, email)
        with pytest.raises(DomainError) as error:
            submit(connection, "d@gmail.com")
        assert error.value.status_code == 409
        assert error.value.code == "slot_full"
        assert LUNCH not in error.value.extra["alternatives"]
        assert len(error.value.extra["alternatives"]) == shift_service.ALTERNATIVE_SLOT_LIMIT

    def test_失敗したトランザクションは取り消され_次の提出に影響しない(self, connection):
        with pytest.raises(DomainError):
            submit(connection, "a@gmail.com", start="15:00", end="11:00")
        # 取り消されていなければ、ここで「トランザクション中」のエラーになる
        assert submit(connection, "a@gmail.com")["slot_key"] == LUNCH

    def test_管理者の手動追加は_メールの大文字小文字を区別せず_期限後も通す(self, connection):
        shift = shift_service.add_shift_as_admin(
            connection, NOW, "A@Gmail.com", "2026-11-24-lunch", "11:00", "15:00", "手動追加"
        )
        assert shift["user_email"] == "a@gmail.com"

    def test_管理者の手動追加は_いない人なら404(self, connection):
        with pytest.raises(DomainError) as error:
            shift_service.add_shift_as_admin(connection, NOW, "nobody@gmail.com", LUNCH, "11:00", "15:00", "")
        assert error.value.status_code == 404

    def test_他人のシフトは_存在しない扱いの404(self, connection):
        shift = submit(connection, "a@gmail.com")
        with pytest.raises(DomainError) as error:
            shift_service.cancel_own_shift(connection, NOW, shift["id"], "b@gmail.com")
        assert error.value.code == "shift_not_found"

    def test_期限後の本人の取消は拒否し_管理者の取消は通す(self, connection):
        shift = submit(connection, "a@gmail.com")
        late = NOW + timedelta(days=1)  # 11-25 の0時を過ぎている
        with pytest.raises(DomainError) as error:
            shift_service.cancel_own_shift(connection, late, shift["id"], "a@gmail.com")
        assert error.value.code == "deadline_passed"

        shift_service.cancel_shift_as_admin(connection, late, shift["id"])
        assert shift_service.list_all_shifts(connection) == []


class TestSlotService:
    def test_上限の初期値は3で_変更が反映される(self, connection):
        assert slot_service.get_capacity(connection, LUNCH) == 3
        slot_service.set_slot_capacity(connection, LUNCH, 5)
        assert slot_service.get_capacity(connection, LUNCH) == 5

    def test_確定人数未満には下げられない(self, connection):
        submit(connection, "a@gmail.com")
        submit(connection, "b@gmail.com")
        with pytest.raises(DomainError) as error:
            slot_service.set_slot_capacity(connection, LUNCH, 1)
        assert error.value.code == "capacity_below_confirmed"
        assert slot_service.get_capacity(connection, LUNCH) == 3

    def test_枠のキーが不正なら422(self, connection):
        with pytest.raises(DomainError) as error:
            slot_service.set_slot_capacity(connection, "bad-key", 3)
        assert error.value.status_code == 422

    def test_月の枠は日数の2倍で_確定人数と押せない理由を含む(self, connection):
        submit(connection, "a@gmail.com")
        slots = slot_service.list_month_slots(connection, NOW, "2026-11")
        assert len(slots) == 60
        target = next(slot for slot in slots if slot["slot_key"] == LUNCH)
        assert (target["confirmed_count"], target["blocked_reason"], target["date"]) == (1, None, date(2026, 11, 25))

    def test_営業しない日を集合で返す(self, connection):
        closed_day_service.add_closed_day(connection, date(2026, 12, 31), "年末")
        assert slot_service.get_closed_dates(connection) == {"2026-12-31"}


class TestScheduleService:
    def test_週は月曜から土曜の6日分(self, connection):
        days = schedule_service.get_week_schedule(connection, date(2026, 11, 26))
        assert days[0]["date"] == date(2026, 11, 23)
        assert len(days) == 6

    def test_予想収入は件数と合計時間(self, connection):
        submit(connection, "a@gmail.com", LUNCH, "11:00", "15:00")
        submit(connection, "a@gmail.com", "2026-11-25-dinner", "17:00", "21:30")
        assert schedule_service.calculate_income(connection, "a@gmail.com") == {"shift_count": 2, "total_hours": 8.5}


class TestUserService:
    def test_追加するとメールが小文字にそろい_重複は拒否される(self, connection):
        user = user_service.add_user(connection, "New@Gmail.com", "新人", "worker")
        assert user["email"] == "new@gmail.com"
        with pytest.raises(DomainError) as error:
            user_service.add_user(connection, "NEW@gmail.com", "重複", "worker")
        assert error.value.code == "user_exists"

    def test_gmail以外は422(self, connection):
        with pytest.raises(DomainError) as error:
            user_service.add_user(connection, "x@example.com", "X", "worker")
        assert error.value.status_code == 422

    def test_自分自身は削除できず_他人は削除できる(self, connection):
        with pytest.raises(DomainError) as error:
            user_service.remove_user(connection, "boss@gmail.com", "BOSS@gmail.com")
        assert error.value.code == "cannot_delete_self"

        user_service.remove_user(connection, "boss@gmail.com", "a@gmail.com")
        assert user_repository.get_user(connection, "a@gmail.com") is None

    def test_初期登録は_既にいる人を上書きしない(self, connection):
        user_service.seed_users(connection, [("a@gmail.com", "別名", "manager")])
        user = user_repository.get_user(connection, "a@gmail.com")
        assert (user["name"], user["role"]) == ("A", "worker")

    def test_初期登録は_SeedUserを渡すと_名前付きで登録される(self, connection):
        user_service.seed_users(connection, [user_service.SeedUser(email="new@gmail.com", name="新人", role="manager")])
        user = user_repository.get_user(connection, "new@gmail.com")
        assert (user["name"], user["role"]) == ("新人", "manager")


class TestAuthService:
    def test_セッションを作ると_トークンで利用者を取り出せる(self, connection):
        token = auth_service.create_session(connection, "a@gmail.com", NOW, 14)
        assert auth_service.authenticate_session(connection, token, NOW)["email"] == "a@gmail.com"

    def test_トークンがなければ401(self, connection):
        with pytest.raises(DomainError) as error:
            auth_service.authenticate_session(connection, None, NOW)
        assert error.value.status_code == 401

    def test_期限切れのセッションは消える(self, connection):
        token = auth_service.create_session(connection, "a@gmail.com", NOW, 14)
        with pytest.raises(DomainError) as error:
            auth_service.authenticate_session(connection, token, NOW + timedelta(days=15))
        assert error.value.code == "session_expired"
        # 消えているので、時刻を戻しても「未ログイン」になる
        with pytest.raises(DomainError) as error:
            auth_service.authenticate_session(connection, token, NOW)
        assert error.value.code == "not_logged_in"

    def test_ログアウトするとトークンは使えない(self, connection):
        token = auth_service.create_session(connection, "a@gmail.com", NOW, 14)
        auth_service.logout(connection, token)
        with pytest.raises(DomainError):
            auth_service.authenticate_session(connection, token, NOW)

    def test_ログアウトにトークンが無くても何も起きない(self, connection):
        auth_service.logout(connection, None)

    def test_店長以外は管理操作を拒否する(self, connection):
        worker = user_repository.get_user(connection, "a@gmail.com")
        with pytest.raises(DomainError) as error:
            auth_service.ensure_manager(worker)
        assert error.value.status_code == 403
        boss = user_repository.get_user(connection, "boss@gmail.com")
        assert auth_service.ensure_manager(boss) is boss

    def test_開発用ログインは_設定が無効なら存在しない扱い(self, connection):
        with pytest.raises(DomainError) as error:
            auth_service.login_with_dev_email(connection, False, "a@gmail.com", NOW, 14)
        assert error.value.status_code == 404

    def test_Googleログインは_検証関数に任せ_クライアントIDを渡す(self, connection):
        seen = {}

        def verifier(token: str, client_id: str) -> dict:
            seen.update(token=token, client_id=client_id)
            return {"iss": "accounts.google.com", "email": "A@gmail.com", "email_verified": True, "sub": "s1"}

        user, token = auth_service.login_with_google(connection, verifier, "cid", "tok", NOW, 14)

        assert (user["email"], bool(token)) == ("a@gmail.com", True)
        assert seen == {"token": "tok", "client_id": "cid"}

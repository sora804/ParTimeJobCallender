"""サービス層の単体テスト（HTTPを通さず、関数を直接呼ぶ）。

APIのテスト（tests/test_*.py）は、HTTP→サービス→DBを通しで確認している。
ここでは、サービスがHTTPなしで使えること（層が分かれていること）と、細かい分岐を確認する。
"""

from datetime import date, datetime, timedelta
from pathlib import Path

import pytest

from app.domain.errors import DomainError
from app.domain.rules import JST, SlotKey, SlotOccupancy, SubmitCondition
from app.domain.shift_inputs import OwnedShift, ShiftChange, ShiftRequest
from app.domain.user_inputs import SeedUser
from app.infrastructure.database import Connection, connect, init_db
from app.repositories import capacities as capacity_repository
from app.repositories import users as user_repository
from app.services import (
    auth_service,
    closed_day_service,
    schedule_service,
    shift_service,
    slot_service,
    user_service,
)
from app.services.request_context import RequestContext

NOW = datetime(2026, 11, 24, 10, 0, tzinfo=JST)
LUNCH = "2026-11-25-lunch"
# submit で使う、ランチの標準的な時間（11:00〜15:00、備考なし）。
LUNCH_TIMES = ShiftChange("11:00", "15:00", "")
# テストで発行するセッションの有効期間（日）。
SESSION_TTL_DAYS = 14
# Googleログインを使わないテストで渡す、呼ばれない検証設定。
UNUSED_GOOGLE_CLIENT = auth_service.GoogleClient(lambda token, client_id: {}, "")


@pytest.fixture
def connection(tmp_path: Path):
    """利用者を登録済みの、一時DBへの接続を返す。"""

    db_path = str(tmp_path / "service.db")
    init_db(db_path)
    seeded_connection = connect(db_path)
    user_service.seed_users(
        seeded_connection,
        [
            ("a@gmail.com", "A", "worker"),
            ("b@gmail.com", "B", "worker"),
            ("c@gmail.com", "C", "worker"),
            ("d@gmail.com", "D", "worker"),
            ("boss@gmail.com", "店長", "manager"),
        ],
    )
    yield seeded_connection
    seeded_connection.close()


def context_at(connection: Connection, now: datetime = NOW) -> RequestContext:
    """業務処理に渡す、DB接続と現在時刻を作る関数。
    connection: Connection DB接続。
    now: datetime 現在時刻。省略すると NOW。
    戻り値: RequestContext DB接続と現在時刻。
    """

    return RequestContext(connection=connection, now=now)


def submit(connection: Connection, email: str, slot_key: str = LUNCH) -> dict:
    """提出を簡単に呼ぶ関数。時間は 11:00〜15:00、備考なし。
    connection: Connection DB接続。
    email: str 提出する人。
    slot_key: str 枠のキー。
    戻り値: dict 確定したシフト。
    """

    return shift_service.submit_shift(context_at(connection), ShiftRequest(email, slot_key, LUNCH_TIMES))


def build_login_policy(
    google_client: auth_service.GoogleClient, dev_login_enabled: bool = True
) -> auth_service.LoginPolicy:
    """テスト用のログインの設定を作る関数。セッションの有効期間は SESSION_TTL_DAYS。
    google_client: auth_service.GoogleClient Googleの検証関数とクライアントID。
    dev_login_enabled: bool 開発用ログインを許可するか。
    戻り値: auth_service.LoginPolicy ログインの設定。
    """

    return auth_service.LoginPolicy(SESSION_TTL_DAYS, dev_login_enabled, google_client)


class TestShiftService:
    def test_submit_returns_shift_and_lists_it(self, connection):
        """提出するとシフトが返り、一覧に出る。"""

        shift = submit(connection, "a@gmail.com")
        assert shift["user_name"] == "A"
        assert [listed["id"] for listed in shift_service.list_my_shifts(connection, "a@gmail.com")] == [shift["id"]]

    def test_submitted_at_is_now_in_milliseconds(self, connection):
        """押下時刻は、引数のnowのミリ秒で記録される。"""

        shift = submit(connection, "a@gmail.com")
        assert shift["submitted_at_ms"] == int(NOW.timestamp() * 1000)

    def test_full_slot_raises_slot_full_with_alternatives(self, connection):
        """満員なら、slot_fullで、別の空き枠を返す。"""

        for email in ["a@gmail.com", "b@gmail.com", "c@gmail.com"]:
            submit(connection, email)
        with pytest.raises(DomainError) as error:
            submit(connection, "d@gmail.com")
        assert error.value.status_code == 409
        assert error.value.code == "slot_full"
        assert LUNCH not in error.value.extra["alternatives"]
        assert len(error.value.extra["alternatives"]) == shift_service.ALTERNATIVE_SLOT_LIMIT

    def test_failed_transaction_is_rolled_back(self, connection):
        """失敗したトランザクションは取り消され、次の提出に影響しない。"""

        with pytest.raises(DomainError):
            shift_service.submit_shift(
                context_at(connection), ShiftRequest("a@gmail.com", LUNCH, ShiftChange("15:00", "11:00", ""))
            )
        # 取り消されていなければ、ここで「トランザクション中」のエラーになる
        assert submit(connection, "a@gmail.com")["slot_key"] == LUNCH

    def test_admin_add_ignores_email_case_and_deadline(self, connection):
        """管理者の手動追加は、メールの大文字小文字を区別せず、期限後も通す。"""

        shift = shift_service.add_shift_as_admin(
            context_at(connection),
            ShiftRequest("A@Gmail.com", "2026-11-24-lunch", ShiftChange("11:00", "15:00", "手動追加")),
        )
        assert shift["user_email"] == "a@gmail.com"

    def test_admin_add_unknown_user_is_404(self, connection):
        """管理者の手動追加は、いない人なら404。"""

        with pytest.raises(DomainError) as error:
            shift_service.add_shift_as_admin(
                context_at(connection), ShiftRequest("nobody@gmail.com", LUNCH, LUNCH_TIMES)
            )
        assert error.value.status_code == 404

    def test_others_shift_is_404(self, connection):
        """他人のシフトは、存在しない扱いの404。"""

        shift = submit(connection, "a@gmail.com")
        with pytest.raises(DomainError) as error:
            shift_service.cancel_own_shift(context_at(connection), OwnedShift(shift["id"], "b@gmail.com"))
        assert error.value.code == "shift_not_found"

    def test_update_own_shift_changes_times_and_note(self, connection):
        """自分のシフトは、時間と備考を変更できる。"""

        shift = submit(connection, "a@gmail.com")
        change = ShiftChange("12:00", "14:00", "遅れて入る")
        updated = shift_service.update_own_shift(context_at(connection), OwnedShift(shift["id"], "a@gmail.com"), change)
        assert (updated["start_time"], updated["end_time"], updated["note"]) == ("12:00", "14:00", "遅れて入る")

    def test_update_own_shift_with_reversed_times_is_422(self, connection):
        """変更でも、終了が開始以前なら422で、元のシフトは変わらない。"""

        shift = submit(connection, "a@gmail.com")
        with pytest.raises(DomainError) as error:
            shift_service.update_own_shift(
                context_at(connection), OwnedShift(shift["id"], "a@gmail.com"), ShiftChange("15:00", "11:00", "")
            )
        assert error.value.status_code == 422
        assert shift_service.list_my_shifts(connection, "a@gmail.com")[0]["start_time"] == "11:00"

    def test_cancel_after_deadline_rejected_for_owner_allowed_for_admin(self, connection):
        """期限後の本人の取消は拒否し、管理者の取消は通す。"""

        shift = submit(connection, "a@gmail.com")
        late = NOW + timedelta(days=1)  # 11-25 の0時を過ぎている
        with pytest.raises(DomainError) as error:
            shift_service.cancel_own_shift(context_at(connection, late), OwnedShift(shift["id"], "a@gmail.com"))
        assert error.value.code == "deadline_passed"

        shift_service.cancel_shift_as_admin(context_at(connection, late), shift["id"])
        assert shift_service.list_all_shifts(connection) == []


class TestSlotService:
    def test_default_capacity_is_3_and_can_be_changed(self, connection):
        """上限の初期値は3で、変更が反映される。"""

        assert slot_service.get_max_capacity(connection, LUNCH) == 3
        slot_service.set_slot_capacity(connection, LUNCH, 5)
        assert slot_service.get_max_capacity(connection, LUNCH) == 5

    def test_capacity_cannot_go_below_confirmed(self, connection):
        """確定人数未満には下げられない。"""

        submit(connection, "a@gmail.com")
        submit(connection, "b@gmail.com")
        with pytest.raises(DomainError) as error:
            slot_service.set_slot_capacity(connection, LUNCH, 1)
        assert error.value.code == "capacity_below_confirmed"
        assert slot_service.get_max_capacity(connection, LUNCH) == 3

    def test_invalid_slot_key_is_422(self, connection):
        """枠のキーが不正なら422。"""

        with pytest.raises(DomainError) as error:
            slot_service.set_slot_capacity(connection, "bad-key", 3)
        assert error.value.status_code == 422

    def test_month_slots_have_two_per_day_with_count_and_reason(self, connection):
        """月の枠は日数の2倍で、確定人数と押せない理由を含む。"""

        submit(connection, "a@gmail.com")
        slots = slot_service.list_month_slots(context_at(connection), "2026-11")
        assert len(slots) == 60
        target = next(slot for slot in slots if slot["slot_key"] == LUNCH)
        assert (target["confirmed_count"], target["blocked_reason"], target["date"]) == (1, None, date(2026, 11, 25))

    def test_month_slots_handle_february(self, connection):
        """2月（28日）も、日数の2倍の枠になる。"""

        slots = slot_service.list_month_slots(context_at(connection), "2026-02")
        assert len(slots) == 56
        assert slots[-1]["slot_key"] == "2026-02-28-dinner"

    def test_month_slots_with_invalid_month_raises_value_error(self, connection):
        """存在しない月はエラー（APIでは入力の検証で先に弾く）。"""

        with pytest.raises(ValueError):
            slot_service.list_month_slots(context_at(connection), "2026-13")

    def test_month_slots_reflect_changed_capacity(self, connection):
        """上限を変更した枠だけ変更後の値になり、他の枠は初期値のまま。"""

        slot_service.set_slot_capacity(connection, LUNCH, 5)
        slots = slot_service.list_month_slots(context_at(connection), "2026-11")
        capacities = {slot["slot_key"]: slot["capacity"] for slot in slots}
        assert (capacities[LUNCH], capacities["2026-11-25-dinner"]) == (5, 3)

    def test_capacity_overrides_accept_slot_key_list_tuple_and_empty(self, connection):
        """上限の変更分の取得は、SlotKeyのリスト・タプル・空のどれでも受け取れる。"""

        slot_service.set_slot_capacity(connection, LUNCH, 5)
        assert capacity_repository.get_capacity_overrides(connection, [SlotKey(LUNCH)]) == {LUNCH: 5}
        assert capacity_repository.get_capacity_overrides(connection, (LUNCH, "2026-11-25-dinner")) == {LUNCH: 5}
        assert capacity_repository.get_capacity_overrides(connection, []) == {}

    def test_open_slot_keys_are_in_order_and_limited(self, connection):
        """空き枠は日付順・ランチ→ディナーの順で、指定した件数まで返る。期限後の枠は含まない。"""

        assert slot_service.find_open_slot_keys(context_at(connection), 3) == [
            "2026-11-24-dinner",
            "2026-11-25-lunch",
            "2026-11-25-dinner",
        ]

    def test_open_slot_keys_skip_full_and_closed_day(self, connection):
        """満員の枠と営業しない日は飛ばす。"""

        slot_service.set_slot_capacity(connection, "2026-11-24-dinner", 0)
        closed_day_service.add_closed_day(connection, date(2026, 11, 25), "臨時休業")
        assert slot_service.find_open_slot_keys(context_at(connection), 2) == ["2026-11-26-lunch", "2026-11-26-dinner"]

    def test_open_slot_keys_return_only_existing_when_fewer_than_max(self, connection):
        """空きが指定より少なければ、7日後までの空き枠だけを返す。日曜は含まない。"""

        open_keys = slot_service.find_open_slot_keys(context_at(connection), 100)
        # 8日 × 2枠 = 16枠から、期限後の当日ランチ1枠と、日曜の2枠を除く
        assert len(open_keys) == 13
        assert open_keys[-1] == "2026-12-01-dinner"
        assert not any(key.startswith("2026-11-29") for key in open_keys)

    def test_open_slot_keys_with_zero_max_is_empty(self, connection):
        """指定が0件なら空。"""

        assert slot_service.find_open_slot_keys(context_at(connection), 0) == []

    def test_is_open_slot_follows_capacity(self, connection):
        """上限に空きがあればTrue、満員ならFalse。"""

        condition = SubmitCondition(now=NOW, closed_dates=set())
        assert slot_service._is_open_slot(connection, SlotKey(LUNCH), condition) is True
        slot_service.set_slot_capacity(connection, LUNCH, 0)
        assert slot_service._is_open_slot(connection, SlotKey(LUNCH), condition) is False

    def test_is_open_slot_is_false_on_closed_date(self, connection):
        """判定条件の営業しない日に当たる枠はFalse。"""

        condition = SubmitCondition(now=NOW, closed_dates={"2026-11-25"})
        assert slot_service._is_open_slot(connection, SlotKey(LUNCH), condition) is False

    def test_month_slot_keys_cover_every_day_in_order(self):
        """月の枠のキーは、初日から末日まで、日付順・ランチ→ディナー順に並ぶ。"""

        slot_keys = slot_service._build_month_slot_keys(date(2026, 11, 1), 30)
        assert len(slot_keys) == 60
        assert slot_keys[:3] == ["2026-11-01-lunch", "2026-11-01-dinner", "2026-11-02-lunch"]
        assert slot_keys[-1] == "2026-11-30-dinner"

    def test_count_confirmed_by_slot_key_counts_only_in_range(self, connection):
        """期間内のシフトを枠ごとに数える。終わりの日は含まず、シフトが無い枠は0。"""

        submit(connection, "a@gmail.com")
        counts = slot_service._count_confirmed_by_slot_key(connection, date(2026, 11, 1), date(2026, 12, 1))
        assert (counts[LUNCH], counts["2026-11-25-dinner"]) == (1, 0)
        assert not slot_service._count_confirmed_by_slot_key(connection, date(2026, 11, 1), date(2026, 11, 25))

    def test_slot_info_contains_values_and_block_reason(self):
        """枠の情報は渡した値と日付・種類を含み、満員なら押せない理由が入る。"""

        condition = SubmitCondition(now=NOW, closed_dates=set())
        open_info = slot_service._build_slot_info(SlotKey(LUNCH), SlotOccupancy(1, 3), condition)
        full_info = slot_service._build_slot_info(SlotKey(LUNCH), SlotOccupancy(3, 3), condition)
        assert open_info == {
            "slot_key": LUNCH,
            "date": date(2026, 11, 25),
            "kind": "lunch",
            "capacity": 3,
            "confirmed_count": 1,
            "blocked_reason": None,
        }
        assert full_info["blocked_reason"] is not None

    def test_closed_dates_returned_as_set(self, connection):
        """営業しない日を集合で返す。"""

        closed_day_service.add_closed_day(connection, date(2026, 12, 31), "年末")
        assert slot_service.get_closed_dates(connection) == {"2026-12-31"}


class TestScheduleService:
    def test_week_is_monday_to_saturday(self, connection):
        """週は月曜から土曜の6日分。"""

        days = schedule_service.get_week_schedule(connection, date(2026, 11, 26))
        assert days[0]["date"] == date(2026, 11, 23)
        assert len(days) == 6

    def test_income_has_count_and_total_hours(self, connection):
        """予想収入は件数と合計時間。"""

        submit(connection, "a@gmail.com", LUNCH)
        dinner = ShiftRequest("a@gmail.com", "2026-11-25-dinner", ShiftChange("17:00", "21:30", ""))
        shift_service.submit_shift(context_at(connection), dinner)
        assert schedule_service.calculate_income(connection, "a@gmail.com") == {"shift_count": 2, "total_hours": 8.5}

    def test_work_hours_is_difference_in_hours(self):
        """勤務時間は、開始から終了までの時間（小数あり）。"""

        assert schedule_service._calculate_work_hours("17:00", "21:30") == 4.5

    def test_work_hours_is_zero_when_end_is_not_after_start(self):
        """終了が開始以前なら、勤務時間は0。"""

        assert schedule_service._calculate_work_hours("15:00", "11:00") == 0.0
        assert schedule_service._calculate_work_hours("11:00", "11:00") == 0.0

    def test_income_is_zero_without_shifts(self, connection):
        """シフトが無ければ、件数も合計時間も0。"""

        assert schedule_service.calculate_income(connection, "a@gmail.com") == {"shift_count": 0, "total_hours": 0}


class TestUserService:
    def test_add_user_lowercases_email_and_rejects_duplicate(self, connection):
        """追加するとメールが小文字にそろい、重複は拒否される。"""

        user = user_service.add_user(connection, SeedUser("New@Gmail.com", "新人", "worker"))
        assert user["email"] == "new@gmail.com"
        with pytest.raises(DomainError) as error:
            user_service.add_user(connection, SeedUser("NEW@gmail.com", "重複", "worker"))
        assert error.value.code == "user_exists"

    def test_add_user_registers_name_and_role(self, connection):
        """追加すると、渡した表示名とロールで登録される。"""

        new_user = SeedUser(email="new@gmail.com", name="新店長", role="manager")
        user = user_service.add_user(connection, new_user)
        assert (user["name"], user["role"]) == ("新店長", "manager")

    def test_non_gmail_is_422(self, connection):
        """gmail以外は422。"""

        with pytest.raises(DomainError) as error:
            user_service.add_user(connection, SeedUser("x@example.com", "X", "worker"))
        assert error.value.status_code == 422

    def test_cannot_delete_manager_even_if_another_manager_exists(self, connection):
        """店長・管理人は、他にもいても削除できない。メールの大文字違いでも同じ。"""

        user_service.add_user(connection, SeedUser("boss2@gmail.com", "副店長", "manager"))
        for email in ["BOSS@gmail.com", "boss2@gmail.com"]:
            with pytest.raises(DomainError) as error:
                user_service.remove_user(connection, email)
            assert (error.value.status_code, error.value.code) == (409, "cannot_delete_manager")
            assert user_repository.get_user(connection, email.lower()) is not None

    def test_can_delete_worker(self, connection):
        """バイトは削除できる。"""

        user_service.remove_user(connection, "A@gmail.com")
        assert user_repository.get_user(connection, "a@gmail.com") is None

    def test_delete_unknown_user_is_404(self, connection):
        """いない利用者の削除は404。"""

        with pytest.raises(DomainError) as error:
            user_service.remove_user(connection, "nobody@gmail.com")
        assert (error.value.status_code, error.value.code) == (404, "user_not_found")

    def test_seed_does_not_overwrite_existing_user(self, connection):
        """初期登録は、既にいる人を上書きしない。"""

        user_service.seed_users(connection, [("a@gmail.com", "別名", "manager")])
        user = user_repository.get_user(connection, "a@gmail.com")
        assert (user["name"], user["role"]) == ("A", "worker")

    def test_seed_with_seed_user_registers_name(self, connection):
        """初期登録は、SeedUserを渡すと、名前付きで登録される。"""

        user_service.seed_users(connection, [SeedUser(email="new@gmail.com", name="新人", role="manager")])
        user = user_repository.get_user(connection, "new@gmail.com")
        assert (user["name"], user["role"]) == ("新人", "manager")


class TestAuthService:
    def test_session_token_returns_user(self, connection):
        """セッションを作ると、トークンで利用者を取り出せる。"""

        token = auth_service.create_session(context_at(connection), "a@gmail.com", SESSION_TTL_DAYS)
        assert auth_service.authenticate_session(context_at(connection), token)["email"] == "a@gmail.com"

    def test_missing_token_is_401(self, connection):
        """トークンがなければ401。"""

        with pytest.raises(DomainError) as error:
            auth_service.authenticate_session(context_at(connection), None)
        assert error.value.status_code == 401

    def test_expired_session_is_deleted(self, connection):
        """期限切れのセッションは消える。"""

        token = auth_service.create_session(context_at(connection), "a@gmail.com", SESSION_TTL_DAYS)
        with pytest.raises(DomainError) as error:
            auth_service.authenticate_session(context_at(connection, NOW + timedelta(days=SESSION_TTL_DAYS + 1)), token)
        assert error.value.code == "session_expired"
        # 消えているので、時刻を戻しても「未ログイン」になる
        with pytest.raises(DomainError) as error:
            auth_service.authenticate_session(context_at(connection), token)
        assert error.value.code == "not_logged_in"

    def test_token_unusable_after_logout(self, connection):
        """ログアウトするとトークンは使えない。"""

        token = auth_service.create_session(context_at(connection), "a@gmail.com", SESSION_TTL_DAYS)
        auth_service.logout(connection, token)
        with pytest.raises(DomainError):
            auth_service.authenticate_session(context_at(connection), token)

    def test_logout_without_token_does_nothing(self, connection):
        """ログアウトにトークンが無くても何も起きない。"""

        auth_service.logout(connection, None)

    def test_non_manager_is_rejected_for_admin_actions(self, connection):
        """店長以外は管理操作を拒否する。"""

        worker = user_repository.get_user(connection, "a@gmail.com")
        with pytest.raises(DomainError) as error:
            auth_service.ensure_manager(worker)
        assert error.value.status_code == 403
        boss = user_repository.get_user(connection, "boss@gmail.com")
        assert auth_service.ensure_manager(boss) is boss

    def test_dev_login_is_404_when_disabled(self, connection):
        """開発用ログインは、設定が無効なら存在しない扱い。"""

        with pytest.raises(DomainError) as error:
            auth_service.login_with_dev_email(
                context_at(connection), build_login_policy(UNUSED_GOOGLE_CLIENT, dev_login_enabled=False), "a@gmail.com"
            )
        assert error.value.status_code == 404

    def test_google_login_passes_client_id_to_verifier(self, connection):
        """Googleログインは、検証関数に任せ、クライアントIDを渡す。"""

        received_args = {}

        def verifier(token: str, client_id: str) -> dict:
            """偽の検証関数。受け取った値を記録し、使える中身を返す。"""

            received_args.update(token=token, client_id=client_id)
            return {"iss": "accounts.google.com", "email": "A@gmail.com", "email_verified": True, "sub": "s1"}

        user, token = auth_service.login_with_google(
            context_at(connection), build_login_policy(auth_service.GoogleClient(verifier, "cid")), "tok"
        )

        assert (user["email"], bool(token)) == ("a@gmail.com", True)
        assert received_args == {"token": "tok", "client_id": "cid"}

    def test_google_login_without_client_id_is_denied(self, connection):
        """クライアントIDが未設定なら、検証関数を呼ばずに拒否する。"""

        def verifier(token: str, client_id: str) -> dict:
            """呼ばれてはいけない偽の検証関数。"""

            raise AssertionError("呼ばれてはいけない")

        with pytest.raises(DomainError) as error:
            auth_service.login_with_google(
                context_at(connection), build_login_policy(auth_service.GoogleClient(verifier, "")), "tok"
            )
        assert error.value.code == "login_denied"

    def test_google_login_with_failing_verifier_is_denied(self, connection):
        """検証関数が失敗したら、理由を問わず拒否する。"""

        def verifier(token: str, client_id: str) -> dict:
            """必ず失敗する偽の検証関数。"""

            raise ValueError("署名が不正")

        with pytest.raises(DomainError) as error:
            auth_service.login_with_google(
                context_at(connection), build_login_policy(auth_service.GoogleClient(verifier, "cid")), "tok"
            )
        assert error.value.status_code == 403

    def test_dev_login_issues_session_when_enabled(self, connection):
        """開発用ログインは、設定が有効なら許可リストの人にセッションを発行する。"""

        policy = build_login_policy(UNUSED_GOOGLE_CLIENT)
        user, token = auth_service.login_with_dev_email(context_at(connection), policy, "A@gmail.com")
        assert user["email"] == "a@gmail.com"
        assert auth_service.authenticate_session(context_at(connection), token)["email"] == "a@gmail.com"

    def test_dev_login_unknown_user_is_denied(self, connection):
        """開発用ログインでも、許可リストにいない人は拒否する。"""

        with pytest.raises(DomainError) as error:
            auth_service.login_with_dev_email(
                context_at(connection), build_login_policy(UNUSED_GOOGLE_CLIENT), "nobody@gmail.com"
            )
        assert error.value.code == "login_denied"


class TestFindActiveUser:
    def test_returns_active_user(self, connection: Connection):
        """許可リストにいる有効な利用者は返す。"""

        user = user_service.find_active_user(connection, "a@gmail.com")
        assert user is not None
        assert user["email"] == "a@gmail.com"

    def test_returns_none_for_unknown_email(self, connection: Connection):
        """許可リストにいないメールは None。"""

        assert user_service.find_active_user(connection, "nobody@gmail.com") is None

    def test_returns_none_for_inactive_user(self, connection: Connection):
        """無効化された利用者は None。"""

        connection.execute("UPDATE users SET active = 0 WHERE email = ?", ("a@gmail.com",))
        assert user_service.find_active_user(connection, "a@gmail.com") is None


class TestCancelShiftAsAdmin:
    def test_cancels_after_deadline(self, connection: Connection):
        """管理者は、提出期限後でも誰のシフトでも取り消せる。"""

        shift = submit(connection, "a@gmail.com")
        shift_service.cancel_shift_as_admin(context_at(connection, NOW + timedelta(days=2)), shift["id"])
        assert shift_service.list_all_shifts(connection) == []

    def test_unknown_shift_is_not_found(self, connection: Connection):
        """存在しないシフトの取消は 404。"""

        with pytest.raises(DomainError) as raised:
            shift_service.cancel_shift_as_admin(context_at(connection), 999)
        assert raised.value.code == "shift_not_found"

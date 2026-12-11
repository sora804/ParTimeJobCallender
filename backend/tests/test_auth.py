"""認証のテスト。開発用ログイン、Googleログイン、セッションの期限・無効化。"""

from datetime import timedelta
from typing import Any

import pytest
from fastapi.testclient import TestClient

from app.api.dependencies import SESSION_COOKIE_NAME
from app.config import Settings
from app.infrastructure.database import connect
from app.main import create_app
from app.services.auth_service import hash_token
from tests.conftest import MANAGER, WORKER, login_client

DENIED_BODY = {"code": "login_denied", "message": "利用できません"}


def create_google_login_client(settings: Settings, claims: dict[str, Any] | Exception) -> TestClient:
    """Googleログインを試すために、検証結果(claims)を返す偽の検証関数つきでアプリを作る関数。
    settings: Settings 設定。
    claims: dict | Exception 検証関数が返す中身、または投げる例外。
    戻り値: TestClient テスト用クライアント。
    """

    def verifier(_token: str, _client_id: str) -> dict[str, Any]:
        """偽の検証関数。指定の中身を返すか、指定の例外を投げる。"""

        if isinstance(claims, Exception):
            raise claims
        return claims

    return TestClient(create_app(settings, google_verifier=verifier))


def build_valid_claims(**overrides: Any) -> dict[str, Any]:
    """正常なGoogleのclaimsを作る関数。
    overrides: 上書きする項目。
    戻り値: dict 検証を通ったIDトークンの中身。
    """

    claims = {
        "iss": "https://accounts.google.com",
        "email": WORKER,
        "email_verified": True,
        "sub": "google-sub-1",
    }
    claims.update(overrides)
    return claims


class TestDevLogin:
    def test_listed_email_can_log_in_and_gets_cookie(self, client):
        """許可リストにいるメールでログインでき、Cookieが入る。"""

        response = client.post("/auth/dev-login", json={"email": WORKER})
        assert response.status_code == 200
        assert response.json() == {"email": WORKER, "name": "田中 太郎", "role": "worker", "active": True}
        assert SESSION_COOKIE_NAME in response.cookies

    def test_cookie_has_httponly_and_samesite_lax(self, client):
        """Cookieは、HttpOnlyとSameSiteLaxが付く。"""

        response = client.post("/auth/dev-login", json={"email": WORKER})
        set_cookie = response.headers["set-cookie"].lower()
        assert "httponly" in set_cookie
        assert "samesite=lax" in set_cookie

    def test_email_is_case_insensitive(self, client):
        """メールは大文字小文字を区別しない。"""

        response = client.post("/auth/dev-login", json={"email": "  TANAKA.Taro@Gmail.com "})
        assert response.status_code == 200

    def test_unlisted_email_is_rejected(self, client):
        """許可リスト外は拒否する。"""

        response = client.post("/auth/dev-login", json={"email": "stranger@gmail.com"})
        assert response.status_code == 403
        assert response.json() == DENIED_BODY

    def test_disabled_by_config_is_404(self, settings):
        """設定で無効なら存在しないものとして扱う。"""

        disabled = Settings(**{**settings.__dict__, "dev_login_enabled": False})
        with TestClient(create_app(disabled)) as client:
            assert client.post("/auth/dev-login", json={"email": WORKER}).status_code == 404

    def test_token_is_stored_as_hash_only(self, client, settings):
        """トークンはDBにハッシュで保存し、そのまま保存しない。"""

        token = client.post("/auth/dev-login", json={"email": WORKER}).cookies[SESSION_COOKIE_NAME]
        connection = connect(settings.database_url)
        stored = [row["token_hash"] for row in connection.execute("SELECT token_hash FROM sessions")]
        connection.close()
        assert hash_token(token) in stored
        assert token not in stored


class TestSession:
    def test_not_logged_in_is_401(self, client):
        """未ログインは401。"""

        response = client.get("/auth/me")
        assert response.status_code == 401
        assert response.json()["code"] == "not_logged_in"

    def test_logged_in_returns_own_info(self, worker):
        """ログイン中は自分の情報を返す。"""

        response = worker.get("/auth/me")
        assert response.status_code == 200
        assert response.json()["email"] == WORKER

    def test_random_token_is_401(self, client):
        """でたらめなトークンは401。"""

        client.cookies.set(SESSION_COOKIE_NAME, "not-a-real-token")
        assert client.get("/auth/me").status_code == 401

    def test_logout_deletes_server_session(self, worker):
        """ログアウトするとサーバー側のセッションも消え、同じトークンは使えない。"""

        token = worker.cookies[SESSION_COOKIE_NAME]
        assert worker.post("/auth/logout").status_code == 204

        worker.cookies.set(SESSION_COOKIE_NAME, token)
        assert worker.get("/auth/me").status_code == 401

    def test_expired_session_is_401(self, worker, clock):
        """有効期限を過ぎると401。"""

        clock.now = clock.now + timedelta(days=14, seconds=1)
        response = worker.get("/auth/me")
        assert response.status_code == 401
        assert response.json()["code"] == "session_expired"

    def test_session_usable_just_before_expiry(self, worker, clock):
        """有効期限の手前ならまだ使える。"""

        clock.now = clock.now + timedelta(days=13, hours=23)
        assert worker.get("/auth/me").status_code == 200

    def test_removed_user_is_rejected_on_next_request(self, app, worker, manager):
        """許可リストから外されると、ログイン済みでも次のリクエストから拒否する。"""

        assert worker.get("/auth/me").status_code == 200
        assert manager.delete(f"/admin/users/{WORKER}").status_code == 204
        assert worker.get("/auth/me").status_code == 401

    def test_role_change_applies_on_next_request(self, app, worker, settings):
        """ロールの変更は次のリクエストから反映される。"""

        assert worker.get("/admin/users").status_code == 403
        connection = connect(settings.database_url)
        connection.execute("UPDATE users SET role = 'manager' WHERE email = %s", (WORKER,))
        connection.close()
        assert worker.get("/admin/users").status_code == 200

    def test_inactive_user_is_403(self, app, worker, settings):
        """無効化された利用者は403。"""

        connection = connect(settings.database_url)
        connection.execute("UPDATE users SET active = 0 WHERE email = %s", (WORKER,))
        connection.close()
        response = worker.get("/auth/me")
        assert response.status_code == 403
        assert response.json()["code"] == "user_inactive"


class TestGoogleLogin:
    def test_valid_token_logs_in_and_links_sub(self, settings):
        """正しいトークンでログインでき、subが紐付く。"""

        with create_google_login_client(settings, build_valid_claims()) as client:
            response = client.post("/auth/google", json={"id_token": "dummy"})
            assert response.status_code == 200
            assert response.json()["email"] == WORKER
            assert SESSION_COOKIE_NAME in response.cookies

        connection = connect(settings.database_url)
        row = connection.execute("SELECT google_sub FROM users WHERE email = %s", (WORKER,)).fetchone()
        connection.close()
        assert row["google_sub"] == "google-sub-1"

    def test_uppercase_email_is_normalized(self, settings):
        """メールが大文字でも小文字にそろえて照合する。"""

        with create_google_login_client(settings, build_valid_claims(email="Tanaka.Taro@GMAIL.com")) as client:
            assert client.post("/auth/google", json={"id_token": "dummy"}).status_code == 200

    @pytest.mark.parametrize(
        ("label", "claims"),
        [
            ("gmail以外", build_valid_claims(email="tanaka.taro@example.com")),
            ("許可リスト外", build_valid_claims(email="stranger@gmail.com")),
            ("メール未確認", build_valid_claims(email_verified=False)),
            ("メール確認の項目なし", {k: v for k, v in build_valid_claims().items() if k != "email_verified"}),
            ("issが違う", build_valid_claims(iss="https://evil.example.com")),
            ("subなし", build_valid_claims(sub="")),
            ("emailなし", {k: v for k, v in build_valid_claims().items() if k != "email"}),
        ],
    )
    def test_all_rejections_return_same_response(self, settings, label, claims):
        """拒否はすべて同じ応答で、理由を返さない。"""

        with create_google_login_client(settings, claims) as client:
            response = client.post("/auth/google", json={"id_token": "dummy"})
            assert response.status_code == 403, label
            assert response.json() == DENIED_BODY, label
            assert SESSION_COOKIE_NAME not in response.cookies, label

    def test_verifier_exception_is_rejected(self, settings):
        """検証関数が例外を投げたら拒否する。"""

        with create_google_login_client(settings, ValueError("署名が不正")) as client:
            response = client.post("/auth/google", json={"id_token": "dummy"})
            assert response.status_code == 403
            assert response.json() == DENIED_BODY

    def test_different_sub_is_rejected(self, settings):
        """紐付け済みのsubと違うsubは拒否する。"""

        with create_google_login_client(settings, build_valid_claims(sub="google-sub-1")) as client:
            assert client.post("/auth/google", json={"id_token": "dummy"}).status_code == 200
        with create_google_login_client(settings, build_valid_claims(sub="another-sub")) as client:
            assert client.post("/auth/google", json={"id_token": "dummy"}).status_code == 403

    def test_same_sub_can_log_in_repeatedly(self, settings):
        """同じsubなら何度でもログインできる。"""

        with create_google_login_client(settings, build_valid_claims()) as client:
            assert client.post("/auth/google", json={"id_token": "dummy"}).status_code == 200
            assert client.post("/auth/google", json={"id_token": "dummy"}).status_code == 200

    def test_inactive_user_is_rejected(self, settings):
        """無効化された利用者は拒否する。"""

        with create_google_login_client(settings, build_valid_claims()) as client:
            connection = connect(settings.database_url)
            connection.execute("UPDATE users SET active = 0 WHERE email = %s", (WORKER,))
            connection.close()
            assert client.post("/auth/google", json={"id_token": "dummy"}).status_code == 403

    def test_google_login_unavailable_without_client_id(self, settings):
        """クライアントID未設定ならGoogleログインは使えない。"""

        unset = Settings(**{**settings.__dict__, "google_client_id": ""})
        with create_google_login_client(unset, build_valid_claims()) as client:
            assert client.post("/auth/google", json={"id_token": "dummy"}).status_code == 403

    def test_verifier_receives_client_id(self, settings):
        """検証関数にはクライアントIDが渡される。"""

        received: dict[str, str] = {}

        def verifier(token: str, client_id: str) -> dict[str, Any]:
            """偽の検証関数。受け取った値を記録し、使える中身を返す。"""

            received.update(token=token, client_id=client_id)
            return build_valid_claims()

        with TestClient(create_app(settings, google_verifier=verifier)) as client:
            client.post("/auth/google", json={"id_token": "my-token"})
        assert received == {"token": "my-token", "client_id": "test-client-id"}


class TestPermissions:
    def test_worker_cannot_use_admin_api(self, worker):
        """バイトは管理APIを使えない。"""

        for method, path in [
            ("get", "/admin/users"),
            ("get", "/admin/shifts"),
            ("get", "/admin/closed-days"),
            ("patch", "/admin/slots/2026-11-25-lunch"),
        ]:
            response = getattr(worker, method)(path, **({"json": {"capacity": 3}} if method == "patch" else {}))
            assert response.status_code == 403, path
            assert response.json()["code"] == "forbidden", path

    def test_not_logged_in_admin_api_is_401(self, client):
        """未ログインは管理APIも401。"""

        assert client.get("/admin/users").status_code == 401

    def test_manager_can_use_admin_api(self, manager):
        """店長は管理APIを使える。"""

        assert manager.get("/admin/users").status_code == 200

    def test_cookies_are_separate_per_user(self, app):
        """利用者ごとにCookieが別で、混ざらない。"""

        with login_client(app, WORKER) as a, login_client(app, MANAGER) as b:
            assert a.get("/auth/me").json()["email"] == WORKER
            assert b.get("/auth/me").json()["email"] == MANAGER

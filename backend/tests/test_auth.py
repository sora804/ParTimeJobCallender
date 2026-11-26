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


def google_client(settings: Settings, claims: dict[str, Any] | Exception) -> TestClient:
    """Googleログインを試すために、検証結果(claims)を返す偽の検証関数つきでアプリを作る関数。
    settings: Settings 設定。
    claims: dict | Exception 検証関数が返す中身、または投げる例外。
    戻り値: TestClient テスト用クライアント。
    """

    def verifier(_token: str, _client_id: str) -> dict[str, Any]:
        if isinstance(claims, Exception):
            raise claims
        return claims

    return TestClient(create_app(settings, google_verifier=verifier))


def valid_claims(**overrides: Any) -> dict[str, Any]:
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
    def test_許可リストにいるメールでログインでき_Cookieが入る(self, client):
        response = client.post("/auth/dev-login", json={"email": WORKER})
        assert response.status_code == 200
        assert response.json() == {"email": WORKER, "name": "田中 太郎", "role": "worker", "active": True}
        assert SESSION_COOKIE_NAME in response.cookies

    def test_Cookieは_HttpOnlyとSameSiteLaxが付く(self, client):
        response = client.post("/auth/dev-login", json={"email": WORKER})
        set_cookie = response.headers["set-cookie"].lower()
        assert "httponly" in set_cookie
        assert "samesite=lax" in set_cookie

    def test_メールは大文字小文字を区別しない(self, client):
        response = client.post("/auth/dev-login", json={"email": "  TANAKA.Taro@Gmail.com "})
        assert response.status_code == 200

    def test_許可リスト外は拒否する(self, client):
        response = client.post("/auth/dev-login", json={"email": "stranger@gmail.com"})
        assert response.status_code == 403
        assert response.json() == DENIED_BODY

    def test_設定で無効なら存在しないものとして扱う(self, settings):
        disabled = Settings(**{**settings.__dict__, "dev_login_enabled": False})
        with TestClient(create_app(disabled)) as client:
            assert client.post("/auth/dev-login", json={"email": WORKER}).status_code == 404

    def test_トークンはDBにハッシュで保存し_そのまま保存しない(self, client, settings):
        token = client.post("/auth/dev-login", json={"email": WORKER}).cookies[SESSION_COOKIE_NAME]
        connection = connect(settings.db_path)
        stored = [row["token_hash"] for row in connection.execute("SELECT token_hash FROM sessions")]
        connection.close()
        assert hash_token(token) in stored
        assert token not in stored


class TestSession:
    def test_未ログインは401(self, client):
        response = client.get("/auth/me")
        assert response.status_code == 401
        assert response.json()["code"] == "not_logged_in"

    def test_ログイン中は自分の情報を返す(self, worker):
        response = worker.get("/auth/me")
        assert response.status_code == 200
        assert response.json()["email"] == WORKER

    def test_でたらめなトークンは401(self, client):
        client.cookies.set(SESSION_COOKIE_NAME, "not-a-real-token")
        assert client.get("/auth/me").status_code == 401

    def test_ログアウトするとサーバー側のセッションも消え_同じトークンは使えない(self, worker):
        token = worker.cookies[SESSION_COOKIE_NAME]
        assert worker.post("/auth/logout").status_code == 204

        worker.cookies.set(SESSION_COOKIE_NAME, token)
        assert worker.get("/auth/me").status_code == 401

    def test_有効期限を過ぎると401(self, worker, clock):
        clock.now = clock.now + timedelta(days=14, seconds=1)
        response = worker.get("/auth/me")
        assert response.status_code == 401
        assert response.json()["code"] == "session_expired"

    def test_有効期限の手前ならまだ使える(self, worker, clock):
        clock.now = clock.now + timedelta(days=13, hours=23)
        assert worker.get("/auth/me").status_code == 200

    def test_許可リストから外されると_ログイン済みでも次のリクエストから拒否する(self, app, worker, manager):
        assert worker.get("/auth/me").status_code == 200
        assert manager.delete(f"/admin/users/{WORKER}").status_code == 204
        assert worker.get("/auth/me").status_code == 401

    def test_ロールの変更は次のリクエストから反映される(self, app, worker, settings):
        assert worker.get("/admin/users").status_code == 403
        connection = connect(settings.db_path)
        connection.execute("UPDATE users SET role = 'manager' WHERE email = ?", (WORKER,))
        connection.close()
        assert worker.get("/admin/users").status_code == 200

    def test_無効化された利用者は403(self, app, worker, settings):
        connection = connect(settings.db_path)
        connection.execute("UPDATE users SET active = 0 WHERE email = ?", (WORKER,))
        connection.close()
        response = worker.get("/auth/me")
        assert response.status_code == 403
        assert response.json()["code"] == "user_inactive"


class TestGoogleLogin:
    def test_正しいトークンでログインでき_subが紐付く(self, settings):
        with google_client(settings, valid_claims()) as client:
            response = client.post("/auth/google", json={"id_token": "dummy"})
            assert response.status_code == 200
            assert response.json()["email"] == WORKER
            assert SESSION_COOKIE_NAME in response.cookies

        connection = connect(settings.db_path)
        row = connection.execute("SELECT google_sub FROM users WHERE email = ?", (WORKER,)).fetchone()
        connection.close()
        assert row["google_sub"] == "google-sub-1"

    def test_メールが大文字でも小文字にそろえて照合する(self, settings):
        with google_client(settings, valid_claims(email="Tanaka.Taro@GMAIL.com")) as client:
            assert client.post("/auth/google", json={"id_token": "dummy"}).status_code == 200

    @pytest.mark.parametrize(
        ("label", "claims"),
        [
            ("gmail以外", valid_claims(email="tanaka.taro@example.com")),
            ("許可リスト外", valid_claims(email="stranger@gmail.com")),
            ("メール未確認", valid_claims(email_verified=False)),
            ("メール確認の項目なし", {k: v for k, v in valid_claims().items() if k != "email_verified"}),
            ("issが違う", valid_claims(iss="https://evil.example.com")),
            ("subなし", valid_claims(sub="")),
            ("emailなし", {k: v for k, v in valid_claims().items() if k != "email"}),
        ],
    )
    def test_拒否はすべて同じ応答で_理由を返さない(self, settings, label, claims):
        with google_client(settings, claims) as client:
            response = client.post("/auth/google", json={"id_token": "dummy"})
            assert response.status_code == 403, label
            assert response.json() == DENIED_BODY, label
            assert SESSION_COOKIE_NAME not in response.cookies, label

    def test_検証関数が例外を投げたら拒否する(self, settings):
        with google_client(settings, ValueError("署名が不正")) as client:
            response = client.post("/auth/google", json={"id_token": "dummy"})
            assert response.status_code == 403
            assert response.json() == DENIED_BODY

    def test_紐付け済みのsubと違うsubは拒否する(self, settings):
        with google_client(settings, valid_claims(sub="google-sub-1")) as client:
            assert client.post("/auth/google", json={"id_token": "dummy"}).status_code == 200
        with google_client(settings, valid_claims(sub="another-sub")) as client:
            assert client.post("/auth/google", json={"id_token": "dummy"}).status_code == 403

    def test_同じsubなら何度でもログインできる(self, settings):
        with google_client(settings, valid_claims()) as client:
            assert client.post("/auth/google", json={"id_token": "dummy"}).status_code == 200
            assert client.post("/auth/google", json={"id_token": "dummy"}).status_code == 200

    def test_無効化された利用者は拒否する(self, settings):
        with google_client(settings, valid_claims()) as client:
            connection = connect(settings.db_path)
            connection.execute("UPDATE users SET active = 0 WHERE email = ?", (WORKER,))
            connection.close()
            assert client.post("/auth/google", json={"id_token": "dummy"}).status_code == 403

    def test_クライアントID未設定ならGoogleログインは使えない(self, settings):
        unset = Settings(**{**settings.__dict__, "google_client_id": ""})
        with google_client(unset, valid_claims()) as client:
            assert client.post("/auth/google", json={"id_token": "dummy"}).status_code == 403

    def test_検証関数にはクライアントIDが渡される(self, settings):
        received: dict[str, str] = {}

        def verifier(token: str, client_id: str) -> dict[str, Any]:
            received.update(token=token, client_id=client_id)
            return valid_claims()

        with TestClient(create_app(settings, google_verifier=verifier)) as client:
            client.post("/auth/google", json={"id_token": "my-token"})
        assert received == {"token": "my-token", "client_id": "test-client-id"}


class TestPermissions:
    def test_バイトは管理APIを使えない(self, worker):
        for method, path in [
            ("get", "/admin/users"),
            ("get", "/admin/shifts"),
            ("get", "/admin/closed-days"),
            ("patch", "/admin/slots/2026-11-25-lunch"),
        ]:
            response = getattr(worker, method)(path, **({"json": {"capacity": 3}} if method == "patch" else {}))
            assert response.status_code == 403, path
            assert response.json()["code"] == "forbidden", path

    def test_未ログインは管理APIも401(self, client):
        assert client.get("/admin/users").status_code == 401

    def test_店長は管理APIを使える(self, manager):
        assert manager.get("/admin/users").status_code == 200

    def test_利用者ごとにCookieが別で_混ざらない(self, app):
        with login_client(app, WORKER) as a, login_client(app, MANAGER) as b:
            assert a.get("/auth/me").json()["email"] == WORKER
            assert b.get("/auth/me").json()["email"] == MANAGER

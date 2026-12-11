"""設定の読み取りの単体テスト。"""

from app.config import DEFAULT_DATABASE_URL, load_settings


def test_database_url_is_read_from_env(monkeypatch):
    """接続先は環境変数から読む。"""

    monkeypatch.setenv("SHIFT_DATABASE_URL", "postgresql://db.example:5432/other")
    assert load_settings().database_url == "postgresql://db.example:5432/other"


def test_database_url_has_default_without_password(monkeypatch):
    """未設定なら、パスワードを含まない既定の接続先になる。"""

    monkeypatch.delenv("SHIFT_DATABASE_URL", raising=False)
    assert load_settings().database_url == DEFAULT_DATABASE_URL
    assert "@" not in DEFAULT_DATABASE_URL

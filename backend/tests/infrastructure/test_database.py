"""インフラ層（PostgreSQLの接続・テーブル作成・トランザクション）の単体テスト。"""

import psycopg
import pytest

from app.infrastructure import database
from app.infrastructure.database import Connection, connect, init_db, locked_write_transaction

INSERT_CLOSED_DAY_SQL = "INSERT INTO closed_days (date, reason) VALUES (%s, '')"
# 接続を拒否されるポート。1番は通常どのサービスも使わない。
UNREACHABLE_DATABASE_URL = "postgresql://localhost:1/shift"


@pytest.fixture
def connection(database_url: str):
    """テーブルを作成済みの接続を返す。"""

    init_db(database_url)
    with connect(database_url) as opened_connection:
        yield opened_connection


def list_closed_dates(connection: Connection) -> list[str]:
    """登録されている営業しない日を取得する関数。
    connection: Connection DB接続。
    戻り値: list[str] 日付順の一覧。
    """

    return [row["date"] for row in connection.execute("SELECT date FROM closed_days ORDER BY date")]


class TestConnect:
    def test_rows_are_read_as_dicts(self, connection: Connection):
        """行は列名で読める辞書になる。"""

        assert connection.execute("SELECT 1 AS total").fetchone() == {"total": 1}

    def test_unreachable_server_raises(self):
        """サーバーにつながらなければ例外になる。"""

        with pytest.raises(psycopg.OperationalError):
            connect(UNREACHABLE_DATABASE_URL)


class TestInitDb:
    def test_can_run_twice_without_losing_data(self, database_url: str, connection: Connection):
        """もう一度実行しても、データは消えない。"""

        connection.execute(INSERT_CLOSED_DAY_SQL, ("2026-11-25",))
        init_db(database_url)
        assert list_closed_dates(connection) == ["2026-11-25"]

    def test_slot_keys_are_compared_by_character_code(self, connection: Connection):
        """枠のキーの範囲検索が、DBの言語設定によらず日付順になる。"""

        rows = connection.execute(
            """
            SELECT column_name, collation_name FROM information_schema.columns
            WHERE table_schema = current_schema() AND column_name = 'slot_key'
            """
        ).fetchall()
        assert rows
        assert {row["collation_name"] for row in rows} == {"C"}

    def test_duplicate_primary_key_raises(self, connection: Connection):
        """同じ日は二重に登録できない。"""

        connection.execute(INSERT_CLOSED_DAY_SQL, ("2026-11-25",))
        with pytest.raises(psycopg.errors.UniqueViolation):
            connection.execute(INSERT_CLOSED_DAY_SQL, ("2026-11-25",))


class TestLockedWriteTransaction:
    def test_commits_on_success(self, database_url: str, connection: Connection):
        """成功すれば確定し、別の接続からも見える。"""

        with locked_write_transaction(connection):
            connection.execute(INSERT_CLOSED_DAY_SQL, ("2026-11-25",))

        with connect(database_url) as other_connection:
            assert list_closed_dates(other_connection) == ["2026-11-25"]

    def test_rolls_back_on_exception(self, connection: Connection):
        """例外が起きたら取り消す。"""

        with pytest.raises(RuntimeError), locked_write_transaction(connection):
            connection.execute(INSERT_CLOSED_DAY_SQL, ("2026-11-25",))
            raise RuntimeError

        assert list_closed_dates(connection) == []

    def test_second_writer_times_out_while_locked(self, database_url: str, connection: Connection, monkeypatch):
        """書き込み中は他の書き込みが待たされ、待ち時間の上限を超えると失敗する。"""

        monkeypatch.setattr(database, "LOCK_TIMEOUT_SECONDS", 1)
        with (
            connect(database_url) as other_connection,
            locked_write_transaction(connection),
            pytest.raises(psycopg.errors.LockNotAvailable),
            locked_write_transaction(other_connection),
        ):
            pass

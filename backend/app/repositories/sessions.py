"""セッションのテーブルの読み書き。業務ルールは判定しない。"""

from app.infrastructure.database import Connection
from app.repositories.base import Row, to_dict


# セッションを保存する関数。
# connection: Connection DB接続。
# token_hash: str トークンのハッシュ。
# email: str ログインした利用者。
# expires_at: str 有効期限（ISO形式）。
def insert_session(connection: Connection, token_hash: str, email: str, expires_at: str) -> None:
    connection.execute(
        "INSERT INTO sessions (token_hash, email, expires_at) VALUES (?, ?, ?)",
        (token_hash, email, expires_at),
    )


# トークンのハッシュからセッションと利用者を取得する関数。
# connection: Connection DB接続。
# token_hash: str トークンのハッシュ。
# 戻り値: dict | None セッションの有効期限と利用者の情報。無ければ None。
def get_session_with_user(connection: Connection, token_hash: str) -> Row | None:
    row = connection.execute(
        """
        SELECT sessions.expires_at, users.*
        FROM sessions JOIN users ON users.email = sessions.email
        WHERE sessions.token_hash = ?
        """,
        (token_hash,),
    ).fetchone()
    return to_dict(row)


# セッションを削除する関数（ログアウト、期限切れの掃除）。
# connection: Connection DB接続。
# token_hash: str 削除するセッションのハッシュ。
def delete_session(connection: Connection, token_hash: str) -> None:
    connection.execute("DELETE FROM sessions WHERE token_hash = ?", (token_hash,))

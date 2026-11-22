"""利用者（許可リスト）のテーブルの読み書き。業務ルールは判定しない。"""

from app.infrastructure.database import Connection
from app.repositories.base import Row, to_dict


# メールアドレスで利用者を1人取得する関数。
# connection: Connection DB接続。
# email: str 小文字にそろえたメールアドレス。
# 戻り値: dict | None 利用者。いなければ None。
def get_user(connection: Connection, email: str) -> Row | None:
    row = connection.execute("SELECT * FROM users WHERE email = ?", (email,)).fetchone()
    return to_dict(row)


# 利用者を全員取得する関数。
# connection: Connection DB接続。
# 戻り値: list[dict] メールアドレス順の利用者一覧。
def list_users(connection: Connection) -> list[Row]:
    rows = connection.execute("SELECT * FROM users ORDER BY email").fetchall()
    return [dict(row) for row in rows]


# 利用者を追加する関数。すでにあれば sqlite3.IntegrityError。
# connection: Connection DB接続。
# email: str 小文字にそろえたメールアドレス。
# name: str 表示名。
# role: str "worker" か "manager"。
def insert_user(connection: Connection, email: str, name: str, role: str) -> None:
    connection.execute(
        "INSERT INTO users (email, name, role, active) VALUES (?, ?, ?, 1)",
        (email, name, role),
    )


# 利用者を削除する関数。紐づくセッションとシフトも一緒に消える（外部キーの連鎖削除）。
# connection: Connection DB接続。
# email: str 削除するメールアドレス。
# 戻り値: bool 削除したらTrue、いなければFalse。
def delete_user(connection: Connection, email: str) -> bool:
    cursor = connection.execute("DELETE FROM users WHERE email = ?", (email,))
    return cursor.rowcount > 0


# 利用者にGoogleのsubを紐付ける関数。
# connection: Connection DB接続。
# email: str 対象のメールアドレス。
# google_sub: str Googleの不変のID。
def set_user_google_sub(connection: Connection, email: str, google_sub: str) -> None:
    connection.execute("UPDATE users SET google_sub = ? WHERE email = ?", (google_sub, email))

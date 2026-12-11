"""利用者（許可リスト）のテーブルの読み書き。業務ルールは判定しない。"""

from app.domain.user_inputs import SeedUser
from app.infrastructure.database import Connection
from app.repositories.base import Row, convert_to_dict, convert_to_dicts


def get_user(connection: Connection, email: str) -> Row | None:
    """メールアドレスで利用者を1人取得する関数。
    connection: Connection DB接続。
    email: str 小文字にそろえたメールアドレス。
    戻り値: dict | None 利用者。いなければ None。
    """

    row = connection.execute("SELECT * FROM users WHERE email = %s", (email,)).fetchone()
    return convert_to_dict(row)


def list_users(connection: Connection) -> list[Row]:
    """利用者を全員取得する関数。
    connection: Connection DB接続。
    戻り値: list[dict] メールアドレス順の利用者一覧。
    """

    rows = connection.execute("SELECT * FROM users ORDER BY email").fetchall()
    return convert_to_dicts(rows)


def insert_user(connection: Connection, new_user: SeedUser) -> None:
    """利用者を追加する関数。すでにあれば psycopg.errors.UniqueViolation。
    connection: Connection DB接続。
    new_user: SeedUser 追加する利用者。メールは小文字にそろえておく。
    """

    connection.execute(
        "INSERT INTO users (email, name, role, active) VALUES (%s, %s, %s, 1)",
        (new_user.email, new_user.name, new_user.role),
    )


def delete_user(connection: Connection, email: str) -> bool:
    """利用者を削除する関数。紐づくセッションとシフトも一緒に消える（外部キーの連鎖削除）。
    connection: Connection DB接続。
    email: str 削除するメールアドレス。
    戻り値: bool 削除したらTrue、いなければFalse。
    """

    cursor = connection.execute("DELETE FROM users WHERE email = %s", (email,))
    return cursor.rowcount > 0


def set_user_google_sub(connection: Connection, email: str, google_sub: str) -> None:
    """利用者にGoogleのsubを紐付ける関数。
    connection: Connection DB接続。
    email: str 対象のメールアドレス。
    google_sub: str Googleの不変のID。
    """

    connection.execute("UPDATE users SET google_sub = %s WHERE email = %s", (google_sub, email))

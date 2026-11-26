"""【サービス層】許可リスト（利用者）の業務処理。"""

from typing import Any, NamedTuple

from app.domain.errors import DomainError
from app.domain.rules import is_allowed_email, normalize_email
from app.infrastructure.database import Connection
from app.repositories import users as user_repository


def list_users(connection: Connection) -> list[dict[str, Any]]:
    """許可リストの利用者を一覧する関数。
    connection: Connection DB接続。
    戻り値: list[dict] メールアドレス順の利用者。
    """

    return user_repository.list_users(connection)


def add_user(connection: Connection, email: str, name: str, role: str) -> dict[str, Any]:
    """許可リストに利用者を追加する関数。@gmail.com のみ。メールは小文字にそろえる。
    connection: Connection DB接続。
    email: str 追加するメール。
    name: str 表示名。
    role: str "worker" か "manager"。
    戻り値: dict 追加した利用者。形式が違えば DomainError(422)、登録済みなら DomainError(409)。
    """

    # ブロック: メールの形式と重複を確認する
    normalized_email = normalize_email(email)
    if not is_allowed_email(normalized_email):
        raise DomainError(422, "invalid_email", "@gmail.com のアドレスのみ登録できます")
    if user_repository.get_user(connection, normalized_email) is not None:
        raise DomainError(409, "user_exists", "すでに登録されています")

    # ブロック: 登録する
    user_repository.insert_user(connection, normalized_email, name, role)
    user = user_repository.get_user(connection, normalized_email)
    assert user is not None
    return user


def remove_user(connection: Connection, manager_email: str, target_email: str) -> None:
    """許可リストから利用者を削除する関数。その人のセッションとシフトも消える（連鎖削除）。
    自分自身は削除できない（管理できる人がいなくなるのを防ぐ）。
    connection: Connection DB接続。
    manager_email: str 操作している店長・管理人のメール。
    target_email: str 削除する利用者のメール。
    戻り値: なし。自分自身なら DomainError(409)、いなければ DomainError(404)。
    """

    target = normalize_email(target_email)
    if target == manager_email:
        raise DomainError(409, "cannot_delete_self", "自分自身は削除できません")
    if not user_repository.delete_user(connection, target):
        raise DomainError(404, "user_not_found", "利用者が見つかりません")


# 起動時に登録する利用者1人分。
# なぜ NamedTuple: tuple[str, str, str] だと並び順が型から読めない。名前を付けつつ、
# 普通のタプルと同じく展開できるので、既存の呼び出し（タプルを渡すテスト）も壊れない。
# email: str ログインに使うメール。
# name: str 表示名。
# role: str "worker" か "manager"。
class SeedUser(NamedTuple):
    email: str
    name: str
    role: str


def seed_users(connection: Connection, users_to_seed: list[SeedUser]) -> None:
    """起動時に、最初の利用者を登録する関数。すでにいる人は変更しない。
    なぜ必要: 許可リストが空だと、誰もログインできず、管理画面で最初の1人も登録できないため。
    connection: Connection DB接続。
    users_to_seed: list[SeedUser] 登録する利用者の一覧。
    """

    # ブロック: 展開して登録する（NamedTuple も素のタプルも同じ順で展開できる）
    for email, name, role in users_to_seed:
        if user_repository.get_user(connection, email) is None:
            user_repository.insert_user(connection, email, name, role)

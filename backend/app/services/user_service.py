"""【サービス層】許可リスト（利用者）の業務処理。"""

from http import HTTPStatus
from typing import Any

from app.domain.errors import DomainError
from app.domain.rules import MANAGER_ROLE, is_allowed_email, normalize_email
from app.domain.user_inputs import SeedUser
from app.infrastructure.database import Connection
from app.repositories import users as user_repository


def list_users(connection: Connection) -> list[dict[str, Any]]:
    """許可リストの利用者を一覧する関数。
    connection: Connection DB接続。
    戻り値: list[dict] メールアドレス順の利用者。
    """

    return user_repository.list_users(connection)


def find_active_user(connection: Connection, email: str) -> dict[str, Any] | None:
    """許可リストにいる有効な利用者を探す関数。ログインと手動追加で同じ条件を使うために共通化する。
    connection: Connection DB接続。
    email: str 小文字にそろえたメール。
    戻り値: dict | None 有効な利用者。いない・無効なら None。
    """

    user = user_repository.get_user(connection, email)
    if user is None or not user["active"]:
        return None
    return user


def add_user(connection: Connection, new_user: SeedUser) -> dict[str, Any]:
    """許可リストに利用者を追加する関数。@gmail.com のみ。メールは小文字にそろえる。
    connection: Connection DB接続。
    new_user: SeedUser 追加する利用者（メール・表示名・ロール）。
    戻り値: dict 追加した利用者。形式が違えば DomainError(422)、登録済みなら DomainError(409)。
    """

    # ブロック: メールの形式と重複を確認する
    normalized_email = normalize_email(new_user.email)
    if not is_allowed_email(normalized_email):
        raise DomainError(HTTPStatus.UNPROCESSABLE_ENTITY, "invalid_email", "@gmail.com のアドレスのみ登録できます")
    if user_repository.get_user(connection, normalized_email) is not None:
        raise DomainError(HTTPStatus.CONFLICT, "user_exists", "すでに登録されています")

    # ブロック: 登録する
    user_repository.insert_user(connection, new_user._replace(email=normalized_email))
    user = user_repository.get_user(connection, normalized_email)
    assert user is not None
    return user


def remove_user(connection: Connection, target_email: str) -> None:
    """許可リストから利用者を削除する関数。その人のセッションとシフトも消える（連鎖削除）。
    店長・管理人は削除できない（管理できる人がいなくなるのを防ぐ）。
    削除の操作ができるのは店長・管理人だけなので、これで自分自身の削除も防げる。
    connection: Connection DB接続。
    target_email: str 削除する利用者のメール。
    戻り値: なし。店長・管理人なら DomainError(409)、いなければ DomainError(404)。
    """

    # ブロック: 削除する相手が店長・管理人なら拒否する
    normalized_email = normalize_email(target_email)
    user = user_repository.get_user(connection, normalized_email)
    if user is not None and user["role"] == MANAGER_ROLE:
        raise DomainError(HTTPStatus.CONFLICT, "cannot_delete_manager", "店長・管理人は削除できません")

    # ブロック: 削除する
    if not user_repository.delete_user(connection, normalized_email):
        raise DomainError(HTTPStatus.NOT_FOUND, "user_not_found", "利用者が見つかりません")


def seed_users(connection: Connection, users_to_seed: list[SeedUser]) -> None:
    """起動時に、最初の利用者を登録する関数。すでにいる人は変更しない。
    なぜ必要: 許可リストが空だと、誰もログインできず、管理画面で最初の1人も登録できないため。
    connection: Connection DB接続。
    users_to_seed: list[SeedUser] 登録する利用者の一覧。
    """

    # ブロック: まだいない人だけ登録する（素のタプルが渡されても SeedUser にそろえる）
    for user_to_seed in users_to_seed:
        seed_user = SeedUser(*user_to_seed)
        if user_repository.get_user(connection, seed_user.email) is None:
            user_repository.insert_user(connection, seed_user)

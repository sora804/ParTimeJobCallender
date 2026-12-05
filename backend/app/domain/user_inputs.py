"""【ドメイン層】利用者の登録で受け渡す入力の型。

なぜドメイン層: サービス層（追加・初期登録）とリポジトリ層（保存）の両方から使うため（リポジトリはサービスに依存できない）。
"""

from typing import NamedTuple


# これから登録する利用者1人分。利用者の追加（add_user）と、起動時の初期登録（seed_users）で使う。
# なぜ NamedTuple: tuple[str, str, str] だと並び順が型から読めない。名前を付けつつ、
# 普通のタプルと同じく展開できるので、seed_users にタプルを渡す呼び出し（テスト）も壊れない。
# email: str ログインに使うメール。
# name: str 表示名。
# role: str "worker" か "manager"。
class SeedUser(NamedTuple):
    email: str
    name: str
    role: str

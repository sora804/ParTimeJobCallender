"""【インフラ層】SQLiteの接続・テーブル定義・トランザクション。

なぜ標準のsqlite3: 規模が小さく（約20人）、ORMを入れるほどでもないため。
「上限を超えて確定しない」を保証するために、書き込みの開始（BEGIN IMMEDIATE）を自分で制御したい。
将来PostgreSQLなどへ移す場合は、SQLをこのファイルと repository.py に閉じ込めてあるので、そこだけ直せばよい。
"""

import sqlite3
from collections.abc import Iterator
from contextlib import contextmanager
from pathlib import Path

# DB接続の型。他の層は sqlite3 を直接importせず、この名前を使う。
# なぜ別名: DBを差し替えるとき、影響が出る場所をこのファイルに限るため。
Connection = sqlite3.Connection

# 他のリクエストが書き込み中のとき、ロックが外れるのを待つ秒数。
# なぜ10秒: 同時押下は一瞬で終わるため、待てば通る。それ以上かかるのは異常なので、失敗させる。
LOCK_TIMEOUT_SECONDS = 10

TABLE_SCHEMA_SQL = """
CREATE TABLE IF NOT EXISTS users (
    email TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    role TEXT NOT NULL CHECK (role IN ('worker', 'manager')),
    active INTEGER NOT NULL DEFAULT 1,
    -- Googleのsub（不変のID）。初回ログイン時に紐付ける。メールは変わりうるため、以降はsubで照合する。
    google_sub TEXT
);

CREATE TABLE IF NOT EXISTS sessions (
    -- トークン本体は保存せず、ハッシュだけ保存する（DBが漏れても、そのままではなりすませない）
    token_hash TEXT PRIMARY KEY,
    email TEXT NOT NULL REFERENCES users(email) ON DELETE CASCADE,
    expires_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS shifts (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_email TEXT NOT NULL REFERENCES users(email) ON DELETE CASCADE,
    -- 枠のキー: "YYYY-MM-DD-lunch" / "YYYY-MM-DD-dinner"
    slot_key TEXT NOT NULL,
    start_time TEXT NOT NULL,
    end_time TEXT NOT NULL,
    note TEXT NOT NULL DEFAULT '',
    -- 押下時刻（サーバー時刻、ミリ秒）。同時押下の判定に使う。
    submitted_at_ms INTEGER NOT NULL,
    -- 同じ人が同じ枠に二重に提出できないようにする（アプリ側の検証漏れがあってもDBで防ぐ）
    UNIQUE (user_email, slot_key)
);
CREATE INDEX IF NOT EXISTS idx_shifts_slot_key ON shifts(slot_key);

CREATE TABLE IF NOT EXISTS slot_capacities (
    slot_key TEXT PRIMARY KEY,
    capacity INTEGER NOT NULL CHECK (capacity >= 0)
);

CREATE TABLE IF NOT EXISTS closed_days (
    date TEXT PRIMARY KEY,
    reason TEXT NOT NULL DEFAULT ''
);
"""


def connect(db_path: str) -> Connection:
    """SQLiteに接続する関数。リクエストごとに1つ作って使う。
    db_path: str SQLiteファイルのパス。
    戻り値: Connection 行を辞書のように読め、トランザクションは手動で制御する接続。
    """

    # ブロック: 接続する。isolation_level=None で、BEGIN/COMMIT を自分で書く（暗黙のトランザクションを使わない）
    connection = sqlite3.connect(db_path, timeout=LOCK_TIMEOUT_SECONDS, isolation_level=None, check_same_thread=False)
    connection.row_factory = sqlite3.Row

    # ブロック: 外部キーを有効にし、読み書きが互いを待たせにくいWALにする
    connection.execute("PRAGMA foreign_keys = ON")
    connection.execute("PRAGMA journal_mode = WAL")
    return connection


def init_db(db_path: str) -> None:
    """テーブルを作る関数。すでにあれば何もしない。
    db_path: str SQLiteファイルのパス。親ディレクトリが無ければ作る。
    """

    # ブロック: 保存先のディレクトリを用意する
    Path(db_path).parent.mkdir(parents=True, exist_ok=True)

    # ブロック: テーブルを作る
    connection = connect(db_path)
    try:
        connection.executescript(TABLE_SCHEMA_SQL)
    finally:
        connection.close()


@contextmanager
def immediate_transaction(connection: Connection) -> Iterator[None]:
    """書き込みトランザクションを開始して、成功すれば確定、例外なら取り消す関数。
    なぜ IMMEDIATE: 「人数を数える→登録する」の間に他のリクエストが割り込めないよう、最初に書き込みロックを取るため。
    connection: Connection 使う接続。
    戻り値: Iterator[None] with文で使う。
    """

    connection.execute("BEGIN IMMEDIATE")
    try:
        yield
    except BaseException:
        connection.execute("ROLLBACK")
        raise
    else:
        connection.execute("COMMIT")

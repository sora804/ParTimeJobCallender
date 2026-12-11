"""【インフラ層】PostgreSQLの接続・テーブル定義・トランザクション。

なぜpsycopgでORMなし: 規模が小さく（約20人）、ORMを入れるほどでもないため。
「上限を超えて確定しない」を保証するロックを、自分で制御したい。
SQLはこのファイルと repositories/ に閉じ込める。
"""

from collections.abc import Iterator
from contextlib import contextmanager
from typing import Any

import psycopg
from psycopg.rows import dict_row

# DB接続の型。他の層は psycopg を直接importせず、この名前を使う。
# なぜ別名: DBを差し替えるとき、影響が出る場所をこのファイルに限るため。
Connection = psycopg.Connection[dict[str, Any]]

# DBサーバーへの接続を待つ秒数。
# なぜ5秒: 同じマシンや近くのサーバーなら一瞬でつながる。サーバーが止まっているときに、待ち続けず失敗させる。
CONNECT_TIMEOUT_SECONDS = 5
# 他のリクエストが書き込み中のとき、ロックが外れるのを待つ秒数。
# なぜ10秒: 同時押下は一瞬で終わるため、待てば通る。それ以上かかるのは異常なので、失敗させる。
LOCK_TIMEOUT_SECONDS = 10
# 書き込みを1件ずつにするためのロックの番号。同じ番号を取る処理どうしが順番待ちになる。値自体に意味はない。
WRITE_LOCK_KEY = 1

# 文字列の列に COLLATE "C" を付ける理由: 枠のキーを文字列の大小で日付の範囲検索しているため。
# DBの言語設定（照合順序）によっては "-" を飛ばして比べるので、文字コード順に固定する。
TABLE_SCHEMA_SQL = """
CREATE TABLE IF NOT EXISTS users (
    email TEXT COLLATE "C" PRIMARY KEY,
    name TEXT NOT NULL,
    role TEXT NOT NULL CHECK (role IN ('worker', 'manager')),
    active INTEGER NOT NULL DEFAULT 1,
    -- Googleのsub（不変のID）。初回ログイン時に紐付ける。メールは変わりうるため、以降はsubで照合する。
    google_sub TEXT
);

CREATE TABLE IF NOT EXISTS sessions (
    -- トークン本体は保存せず、ハッシュだけ保存する（DBが漏れても、そのままではなりすませない）
    token_hash TEXT PRIMARY KEY,
    email TEXT COLLATE "C" NOT NULL REFERENCES users(email) ON DELETE CASCADE,
    expires_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS shifts (
    id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    user_email TEXT COLLATE "C" NOT NULL REFERENCES users(email) ON DELETE CASCADE,
    -- 枠のキー: "YYYY-MM-DD-lunch" / "YYYY-MM-DD-dinner"
    slot_key TEXT COLLATE "C" NOT NULL,
    start_time TEXT NOT NULL,
    end_time TEXT NOT NULL,
    note TEXT NOT NULL DEFAULT '',
    -- 押下時刻（サーバー時刻、ミリ秒）。同時押下の判定に使う。ミリ秒は INTEGER の上限を超えるため BIGINT。
    submitted_at_ms BIGINT NOT NULL,
    -- 同じ人が同じ枠に二重に提出できないようにする（アプリ側の検証漏れがあってもDBで防ぐ）
    UNIQUE (user_email, slot_key)
);
CREATE INDEX IF NOT EXISTS idx_shifts_slot_key ON shifts(slot_key);

CREATE TABLE IF NOT EXISTS slot_capacities (
    slot_key TEXT COLLATE "C" PRIMARY KEY,
    -- APIは上限人数の最大値を決めていないため、桁あふれしにくい BIGINT にする
    capacity BIGINT NOT NULL CHECK (capacity >= 0)
);

CREATE TABLE IF NOT EXISTS closed_days (
    date TEXT COLLATE "C" PRIMARY KEY,
    reason TEXT NOT NULL DEFAULT ''
);
"""


def connect(database_url: str) -> Connection:
    """PostgreSQLに接続する関数。リクエストごとに1つ作って使う。
    database_url: str 接続先（"postgresql://ユーザー:パスワード@ホスト:ポート/DB名"）。
    戻り値: Connection 行を辞書として読め、トランザクションは明示したときだけ使う接続。
    """

    # ブロック: 接続する。autocommit=True で、暗黙のトランザクションを使わない
    connection = psycopg.connect(
        database_url, autocommit=True, row_factory=dict_row, connect_timeout=CONNECT_TIMEOUT_SECONDS
    )

    # ブロック: ロック待ちの上限を設定する（PostgreSQLの初期値は無制限のため）
    connection.execute("SELECT set_config('lock_timeout', %s, false)", (f"{LOCK_TIMEOUT_SECONDS}s",))
    return connection


def init_db(database_url: str) -> None:
    """テーブルを作る関数。すでにあれば何もしない。
    database_url: str 接続先。データベース自体は作成済みであること。
    """

    # ブロック: テーブルを作る。複数のプロセスが同時に起動しても衝突しないよう、ロックを取ってから実行する
    with connect(database_url) as connection, locked_write_transaction(connection):
        connection.execute(TABLE_SCHEMA_SQL)


@contextmanager
def locked_write_transaction(connection: Connection) -> Iterator[None]:
    """書き込みトランザクションを開始して、成功すれば確定、例外なら取り消す関数。
    なぜ最初にロックを取る: 「人数を数える→登録する」の間に他のリクエストが割り込めないようにするため。
    なぜ行ロックでなくアドバイザリロック: まだ1件も無い枠には、ロックする行が無いため。
    ロックはトランザクションの終了で自動的に外れる。
    connection: Connection 使う接続。
    戻り値: Iterator[None] with文で使う。
    """

    with connection.transaction():
        connection.execute("SELECT pg_advisory_xact_lock(%s)", (WRITE_LOCK_KEY,))
        yield

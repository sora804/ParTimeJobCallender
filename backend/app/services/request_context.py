"""【サービス層】1回のリクエストの処理で共通に使う値。

なぜまとめる: ほぼすべての業務処理が「DB接続」と「現在時刻」を使う（横断的関心事）。
別々の引数で持ち回ると引数が多くなるため、1つにまとめて渡す。
"""

from dataclasses import dataclass
from datetime import datetime

from app.infrastructure.database import Connection


@dataclass(frozen=True)
class RequestContext:
    """1回のリクエストの処理に使う、DB接続と現在時刻。

    connection: Connection DB接続。
    now: datetime 現在時刻（日本時間）。リクエストの間は同じ時刻を使い、判定が途中でずれないようにする。
    """

    connection: Connection
    now: datetime

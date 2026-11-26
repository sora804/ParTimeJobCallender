"""【インフラ層】GoogleのIDトークンの検証（外部サービスとの通信）。

なぜ google-auth: 署名（Googleの公開鍵）、aud、exp、issの検証を自前で実装すると、検証漏れが認証の抜けになるため。
業務ルール（メール・許可リストの確認）は、ここではなくサービス層（auth_service）で行う。
"""

from collections.abc import Callable
from typing import Any

from google.auth.transport import requests as google_requests
from google.oauth2 import id_token as google_id_token

# IDトークンを検証して、中身(claims)を返す関数の型。テストで差し替えられるようにしている。
GoogleVerifier = Callable[[str, str], dict[str, Any]]


def verify_google_id_token(token: str, client_id: str) -> dict[str, Any]:
    """GoogleのIDトークンを検証する関数（本番用）。
    token: str フロントから受け取ったIDトークン。
    client_id: str 自アプリのGoogleクライアントID。aud がこれと一致しなければ失敗する。
    戻り値: dict[str, Any] 検証を通ったトークンの中身。失敗時は例外。
    """

    claims = google_id_token.verify_oauth2_token(token, google_requests.Request(), client_id)
    return dict(claims)

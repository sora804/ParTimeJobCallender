"""【サービス層】認証・セッションの業務処理。

方式: Googleの認証結果を確認したあと、サーバー側で独自のセッションを発行する（Cookieに入れるのはAPI層の仕事）。
なぜサーバー側セッション（DBに保存）: 利用者が約20人と小さく、DBに持つ方式がいちばん単純で、
ロール変更や許可リストからの削除を次のリクエストから確実に反映できるため（docs/backend/技術スタック.md）。
HTTP（Cookie・リクエスト）は知らない。トークンの受け渡しは引数と戻り値で行う。
"""

import hashlib
import logging
import secrets
from datetime import datetime, timedelta
from typing import Any

from app.domain.errors import DomainError
from app.domain.rules import is_allowed_email, normalize_email
from app.infrastructure.database import Connection
from app.infrastructure.google_id_token import GoogleVerifier
from app.repositories import sessions as session_repository
from app.repositories import users as user_repository

logger = logging.getLogger(__name__)

GOOGLE_ISSUERS = {"accounts.google.com", "https://accounts.google.com"}


def hash_token(token: str) -> str:
    """トークンをハッシュにする関数。DBにはハッシュだけ保存する（DBが漏れても、そのままではなりすませない）。
    token: str セッションのトークン。
    戻り値: str SHA-256の16進文字列。
    """

    return hashlib.sha256(token.encode("utf-8")).hexdigest()


def login_denied(reason: str, email: str | None = None) -> DomainError:
    """ログインを拒否する例外を作る関数。理由は細かく返さず、すべて同じ応答にする（docs/backend: 拒否時の扱い）。
    reason: str ログに残す理由（利用者には返さない）。
    email: str | None 試行されたメール（分かれば）。
    戻り値: DomainError 403の例外。raise して使う。
    """

    logger.warning("ログイン拒否: reason=%s email=%s", reason, email)
    return DomainError(403, "login_denied", "利用できません")


def create_session(connection: Connection, email: str, now: datetime, ttl_days: int) -> str:
    """セッションを作ってトークンを返す関数。
    connection: Connection DB接続。
    email: str ログインした利用者のメール。
    now: datetime 現在時刻。
    ttl_days: int 有効期間（日）。
    戻り値: str Cookieに入れるトークン（DBにはハッシュだけ保存する）。
    """

    token = secrets.token_urlsafe(32)
    expires_at = (now + timedelta(days=ttl_days)).isoformat()
    session_repository.insert_session(connection, hash_token(token), email, expires_at)
    return token


def login_with_dev_email(
    connection: Connection, dev_login_enabled: bool, email: str, now: datetime, ttl_days: int
) -> tuple[dict[str, Any], str]:
    """開発用ログイン。許可リストにいる有効な利用者なら、メールだけでセッションを発行する（Googleなし）。
    なぜ用意する: Googleのクライアントが未発行でも画面を動かせるように。設定で有効にした時だけ使え、本番では無効にする。
    connection: Connection DB接続。
    dev_login_enabled: bool 開発用ログインを許可する設定か。falseなら存在しないものとして扱う。
    email: str ログインするメール。
    now: datetime 現在時刻。
    ttl_days: int セッションの有効期間（日）。
    戻り値: tuple[dict, str] ログインした利用者と、セッションのトークン。
    """

    # ブロック: 設定で無効なら、存在しないものとして扱う
    if not dev_login_enabled:
        raise DomainError(404, "not_found", "見つかりません")

    # ブロック: 許可リストにいる有効な利用者か確認する
    normalized_email = normalize_email(email)
    user = user_repository.get_user(connection, normalized_email)
    if user is None or not user["active"]:
        raise login_denied("dev-login: 許可リスト外", normalized_email)

    # ブロック: セッションを発行する
    return user, create_session(connection, normalized_email, now, ttl_days)


def authorize_google_user(connection: Connection, claims: dict[str, Any]) -> dict[str, Any]:
    """Googleのclaimsを確認し、許可された利用者を返す関数。
    流れ: iss → メール確認済み → @gmail.com → subあり → 許可リスト → sub紐付け（backend/README.md「ログインの流れ」）。
    connection: Connection DB接続。
    claims: dict[str, Any] 検証済みのIDトークンの中身。
    戻り値: dict 許可リストにいる有効な利用者。確認に失敗したら DomainError(403)。
    """

    # ブロック: iss・メール確認済み・@gmail.com・sub の有無を確認する（メールは小文字にそろえて比較する）
    email = normalize_email(str(claims.get("email", "")))
    google_sub = str(claims.get("sub", ""))
    if claims.get("iss") not in GOOGLE_ISSUERS:
        raise login_denied("iss不正", email)
    if claims.get("email_verified") is not True:
        raise login_denied("メール未確認", email)
    if not is_allowed_email(email):
        raise login_denied("gmail以外", email)
    if not google_sub:
        raise login_denied("subなし", email)

    # ブロック: 許可リストにいて有効か確認する
    user = user_repository.get_user(connection, email)
    if user is None or not user["active"]:
        raise login_denied("許可リスト外", email)

    # ブロック: subを紐付ける（初回）。以降は、別のsubからのログインを拒否する
    if user["google_sub"] is None:
        user_repository.set_user_google_sub(connection, email, google_sub)
    elif user["google_sub"] != google_sub:
        raise login_denied("sub不一致", email)
    return user


def login_with_google(
    connection: Connection,
    verifier: GoogleVerifier,
    client_id: str,
    id_token: str,
    now: datetime,
    ttl_days: int,
) -> tuple[dict[str, Any], str]:
    """Googleログイン。IDトークンを検証し、許可リストを確認してセッションを発行する。
    connection: Connection DB接続。
    verifier: GoogleVerifier IDトークンの検証関数（本番はGoogleの公開鍵で検証。テストでは偽物に差し替える）。
    client_id: str 自アプリのGoogleクライアントID。空なら使えない。
    id_token: str フロントから受け取ったIDトークン。
    now: datetime 現在時刻。
    ttl_days: int セッションの有効期間（日）。
    戻り値: tuple[dict, str] ログインした利用者と、セッションのトークン。失敗はすべて同じ応答（403）。
    """

    # ブロック: クライアントIDが未設定ならGoogleログインは使えない
    if not client_id:
        raise login_denied("クライアントID未設定")

    # ブロック: IDトークンを検証する（失敗の理由は利用者に返さない）
    try:
        claims = verifier(id_token, client_id)
    except Exception as error:  # 署名不正・期限切れ・aud不一致・通信失敗など、どれも拒否に倒す
        raise login_denied(f"トークン検証失敗: {type(error).__name__}") from error

    # ブロック: メール・許可リスト・subを確認して、セッションを発行する
    user = authorize_google_user(connection, claims)
    return user, create_session(connection, user["email"], now, ttl_days)


def authenticate_session(connection: Connection, token: str | None, now: datetime) -> dict[str, Any]:
    """セッションのトークンから、ログイン中の利用者を取り出す関数。全APIの入口で使う。
    なぜ毎回DBを見る: ロール変更や許可リストからの削除を、次のリクエストから反映するため。
    connection: Connection DB接続。
    token: str | None Cookieから取り出したトークン。無ければ None。
    now: datetime 現在時刻。
    戻り値: dict ログイン中の利用者。未ログイン・期限切れ・無効化済みなら DomainError。
    """

    # ブロック: トークンからセッションを探す
    if not token:
        raise DomainError(401, "not_logged_in", "ログインしてください")
    session = session_repository.get_session_with_user(connection, hash_token(token))
    if session is None:
        raise DomainError(401, "not_logged_in", "ログインしてください")

    # ブロック: 期限切れのセッションは消して拒否する
    if datetime.fromisoformat(session["expires_at"]) <= now:
        session_repository.delete_session(connection, hash_token(token))
        raise DomainError(401, "session_expired", "ログインの有効期限が切れました。もう一度ログインしてください")

    # ブロック: 許可リストから外された（無効化された）利用者は拒否する
    if not session["active"]:
        raise DomainError(403, "user_inactive", "利用できません")
    return session


def logout(connection: Connection, token: str | None) -> None:
    """ログアウト。サーバー側のセッションを消す。
    なぜサーバー側も消す: Cookieだけ消しても、盗まれたトークンが有効なまま残るため。
    connection: Connection DB接続。
    token: str | None Cookieのトークン。無ければ何もしない。
    """

    if token:
        session_repository.delete_session(connection, hash_token(token))


def ensure_manager(user: dict[str, Any]) -> dict[str, Any]:
    """店長・管理人であることを確認する関数。管理系の操作の前に使う。
    user: dict ログイン中の利用者。
    戻り値: dict 店長・管理人の利用者。それ以外は DomainError(403)。
    """

    if user["role"] != "manager":
        raise DomainError(403, "forbidden", "この操作は店長・管理人のみ行えます")
    return user

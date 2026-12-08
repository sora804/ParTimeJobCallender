"""【サービス層】認証・セッションの業務処理。

方式: Googleの認証結果を確認したあと、サーバー側で独自のセッションを発行する（Cookieに入れるのはAPI層の仕事）。
なぜサーバー側セッション（DBに保存）: 利用者が約20人と小さく、DBに持つ方式がいちばん単純で、
ロール変更や許可リストからの削除を次のリクエストから確実に反映できるため（docs-JA/backend/技術スタック.md）。
HTTP（Cookie・リクエスト）は知らない。トークンの受け渡しは引数と戻り値で行う。
"""

import hashlib
import logging
import secrets
from datetime import datetime, timedelta
from http import HTTPStatus
from typing import Any, NamedTuple

from app.domain.errors import DomainError
from app.domain.rules import MANAGER_ROLE, is_allowed_email, normalize_email
from app.infrastructure.database import Connection
from app.infrastructure.google_id_token import GoogleVerifier
from app.repositories import sessions as session_repository
from app.repositories import users as user_repository
from app.repositories.sessions import SessionRecord
from app.services import user_service
from app.services.request_context import RequestContext

logger = logging.getLogger(__name__)

# IDトークンの発行者として認める値。Google以外が発行したトークンを拒否するため。
ALLOWED_GOOGLE_ISSUERS = {"accounts.google.com", "https://accounts.google.com"}
# セッションのトークンの長さ（バイト）。推測されない十分な長さとして、secrets の推奨値の32バイトにする。
SESSION_TOKEN_BYTES = 32


# Googleログインに使う、自アプリ側の設定一式。
# なぜまとめる: 検証関数とクライアントIDは必ず一緒に使うため。引数を減らし、渡し忘れを防ぐ。
# verifier: GoogleVerifier IDトークンの検証関数（本番はGoogleの公開鍵で検証。テストでは偽物に差し替える）。
# client_id: str 自アプリのGoogleクライアントID。空なら使えない。
class GoogleClient(NamedTuple):
    verifier: GoogleVerifier
    client_id: str


# ログインのしかたを決める設定一式。
# なぜまとめる: どのログインも同じ設定を使うため。引数を減らし、設定の読み取りをAPI層の1か所にまとめる。
# session_ttl_days: int セッションの有効期間（日）。
# dev_login_enabled: bool 開発用ログインを許可するか。falseなら存在しないものとして扱う。
# google_client: GoogleClient Googleログインの検証関数とクライアントID。
class LoginPolicy(NamedTuple):
    session_ttl_days: int
    dev_login_enabled: bool
    google_client: GoogleClient


def hash_token(token: str) -> str:
    """トークンをハッシュにする関数。DBにはハッシュだけ保存する（DBが漏れても、そのままではなりすませない）。
    token: str セッションのトークン。
    戻り値: str SHA-256の16進文字列。
    """

    return hashlib.sha256(token.encode("utf-8")).hexdigest()


def build_login_denied_error(reason: str, email: str | None = None) -> DomainError:
    """ログインを拒否する例外を作る関数。理由は細かく返さず、すべて同じ応答にする（docs-JA/backend: 拒否時の扱い）。
    reason: str ログに残す理由（利用者には返さない）。
    email: str | None 試行されたメール（分かれば）。
    戻り値: DomainError 403の例外。raise して使う。
    """

    logger.warning("ログイン拒否: reason=%s email=%s", reason, email)
    return DomainError(HTTPStatus.FORBIDDEN, "login_denied", "利用できません")


def build_not_logged_in_error() -> DomainError:
    """未ログインの例外を作る関数。
    戻り値: DomainError 401の例外。raise して使う。
    """

    return DomainError(HTTPStatus.UNAUTHORIZED, "not_logged_in", "ログインしてください")


def create_session(context: RequestContext, email: str, ttl_days: int) -> str:
    """セッションを作ってトークンを返す関数。
    context: RequestContext DB接続と現在時刻。
    email: str ログインした利用者のメール。
    ttl_days: int 有効期間（日）。
    戻り値: str Cookieに入れるトークン（DBにはハッシュだけ保存する）。
    """

    # ブロック: トークンを作り、ハッシュと有効期限を保存する
    token = secrets.token_urlsafe(SESSION_TOKEN_BYTES)
    expires_at = (context.now + timedelta(days=ttl_days)).isoformat()
    session_repository.insert_session(context.connection, SessionRecord(hash_token(token), email, expires_at))
    return token


def login_with_dev_email(context: RequestContext, policy: LoginPolicy, email: str) -> tuple[dict[str, Any], str]:
    """開発用ログイン。許可リストにいる有効な利用者なら、メールだけでセッションを発行する（Googleなし）。
    なぜ用意する: Googleのクライアントが未発行でも画面を動かせるように。設定で有効にした時だけ使え、本番では無効にする。
    context: RequestContext DB接続と現在時刻。
    policy: LoginPolicy 開発用ログインを許可するかと、セッションの有効期間。
    email: str ログインするメール。
    戻り値: tuple[dict, str] ログインした利用者と、セッションのトークン。
    """

    # ブロック: 設定で無効なら、存在しないものとして扱う
    if not policy.dev_login_enabled:
        raise DomainError(HTTPStatus.NOT_FOUND, "not_found", "見つかりません")

    # ブロック: 許可リストにいる有効な利用者か確認する
    normalized_email = normalize_email(email)
    user = user_service.find_active_user(context.connection, normalized_email)
    if user is None:
        raise build_login_denied_error("dev-login: 許可リスト外", normalized_email)

    # ブロック: セッションを発行する
    return user, create_session(context, normalized_email, policy.session_ttl_days)


def _validate_google_claims(claims: dict[str, Any]) -> tuple[str, str]:
    """Googleのclaimsが、このアプリで使える内容か確認する関数。
    確認の順: iss → メール確認済み → @gmail.com → subあり（backend/README.md「ログインの流れ」）。
    claims: dict[str, Any] 検証済みのIDトークンの中身。
    戻り値: tuple[str, str] 小文字にそろえたメールと、Googleのsub。使えなければ DomainError(403)。
    """

    # ブロック: メールは小文字にそろえて比較する
    email = normalize_email(str(claims.get("email", "")))
    google_sub = str(claims.get("sub", ""))

    # ブロック: 1つずつ確認し、失敗したらすぐ拒否する
    if claims.get("iss") not in ALLOWED_GOOGLE_ISSUERS:
        raise build_login_denied_error("iss不正", email)
    if claims.get("email_verified") is not True:
        raise build_login_denied_error("メール未確認", email)
    if not is_allowed_email(email):
        raise build_login_denied_error("gmail以外", email)
    if not google_sub:
        raise build_login_denied_error("subなし", email)
    return email, google_sub


def _bind_google_sub(connection: Connection, user: dict[str, Any], google_sub: str) -> None:
    """利用者にGoogleのsubを紐付ける関数。初回は保存し、以降は別のsubからのログインを拒否する。
    なぜsubで照合: メールは変わりうるが、subは変わらないため。
    connection: Connection DB接続。
    user: dict[str, Any] 許可リストにいる利用者。
    google_sub: str ログインしてきたGoogleのsub。
    戻り値: なし。subが一致しなければ DomainError(403)。
    """

    # ブロック: 初回は紐付けて終わる
    if user["google_sub"] is None:
        user_repository.set_user_google_sub(connection, user["email"], google_sub)
        return

    # ブロック: 2回目以降は、紐付け済みのsubと一致するか確認する
    if user["google_sub"] != google_sub:
        raise build_login_denied_error("sub不一致", user["email"])


def authorize_google_user(connection: Connection, claims: dict[str, Any]) -> dict[str, Any]:
    """Googleのclaimsを確認し、許可された利用者を返す関数。
    connection: Connection DB接続。
    claims: dict[str, Any] 検証済みのIDトークンの中身。
    戻り値: dict 許可リストにいる有効な利用者。確認に失敗したら DomainError(403)。
    """

    # ブロック: claimsの内容を確認する
    email, google_sub = _validate_google_claims(claims)

    # ブロック: 許可リストにいて有効か確認する
    user = user_service.find_active_user(connection, email)
    if user is None:
        raise build_login_denied_error("許可リスト外", email)

    # ブロック: subを紐付ける（初回）か、照合する（2回目以降）
    _bind_google_sub(connection, user, google_sub)
    return user


def login_with_google(context: RequestContext, policy: LoginPolicy, id_token: str) -> tuple[dict[str, Any], str]:
    """Googleログイン。IDトークンを検証し、許可リストを確認してセッションを発行する。
    context: RequestContext DB接続と現在時刻。
    policy: LoginPolicy Googleの検証関数・クライアントIDと、セッションの有効期間。
    id_token: str フロントから受け取ったIDトークン。
    戻り値: tuple[dict, str] ログインした利用者と、セッションのトークン。失敗はすべて同じ応答（403）。
    """

    # ブロック: クライアントIDが未設定ならGoogleログインは使えない
    google_client = policy.google_client
    if not google_client.client_id:
        raise build_login_denied_error("クライアントID未設定")

    # ブロック: IDトークンを検証する（失敗の理由は利用者に返さない）
    try:
        claims = google_client.verifier(id_token, google_client.client_id)
    except Exception as error:  # 署名不正・期限切れ・aud不一致・通信失敗など、どれも拒否に倒す
        raise build_login_denied_error(f"トークン検証失敗: {type(error).__name__}") from error

    # ブロック: メール・許可リスト・subを確認して、セッションを発行する
    user = authorize_google_user(context.connection, claims)
    return user, create_session(context, user["email"], policy.session_ttl_days)


def authenticate_session(context: RequestContext, token: str | None) -> dict[str, Any]:
    """セッションのトークンから、ログイン中の利用者を取り出す関数。全APIの入口で使う。
    なぜ毎回DBを見る: ロール変更や許可リストからの削除を、次のリクエストから反映するため。
    context: RequestContext DB接続と現在時刻。
    token: str | None Cookieから取り出したトークン。無ければ None。
    戻り値: dict ログイン中の利用者。未ログイン・期限切れ・無効化済みなら DomainError。
    """

    # ブロック: トークンからセッションを探す
    if not token:
        raise build_not_logged_in_error()
    session = session_repository.get_session_with_user(context.connection, hash_token(token))
    if session is None:
        raise build_not_logged_in_error()

    # ブロック: 期限切れのセッションは消して拒否する
    if datetime.fromisoformat(session["expires_at"]) <= context.now:
        session_repository.delete_session(context.connection, hash_token(token))
        raise DomainError(
            HTTPStatus.UNAUTHORIZED, "session_expired", "ログインの有効期限が切れました。もう一度ログインしてください"
        )

    # ブロック: 許可リストから外された（無効化された）利用者は拒否する
    if not session["active"]:
        raise DomainError(HTTPStatus.FORBIDDEN, "user_inactive", "利用できません")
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

    if user["role"] != MANAGER_ROLE:
        raise DomainError(HTTPStatus.FORBIDDEN, "forbidden", "この操作は店長・管理人のみ行えます")
    return user

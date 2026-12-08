"""【ドメイン層】業務上のエラー。

なぜ専用の例外: フロントが「同時押下で落ちた（slot_full）」と通常の失敗を区別して表示できるよう、
エラーを `code`（機械が読む）と `message`（人が読む）で必ず返すため（docs-JA/frontend: エラー表示の区別）。
"""

from typing import Any


class DomainError(Exception):
    """APIが返す業務上のエラー。"""

    def __init__(self, status_code: int, code: str, message: str) -> None:
        """エラーを作る関数。追加情報が必要なときは add_extra で付ける。
        status_code: int HTTPステータス。
        code: str 機械が読むエラー種別（例: "slot_full"）。
        message: str 利用者に見せてよい日本語の説明。
        """

        super().__init__(message)
        self.status_code = status_code
        self.code = code
        self.message = message
        self.extra: dict[str, Any] = {}

    def add_extra(self, extra: dict[str, Any]) -> "DomainError":
        """エラーに追加情報を付ける関数。
        なぜ別の関数: 追加情報を使うエラーは一部だけなので、作る関数の引数を増やさないため。
        extra: dict[str, Any] 追加情報（例: 別の空き枠の一覧）。
        戻り値: DomainError 追加情報を付けた自分自身。そのまま raise できる。
        """

        self.extra = {**self.extra, **extra}
        return self

    def build_body(self) -> dict[str, Any]:
        """レスポンスの本文にする辞書を作る関数。
        戻り値: dict[str, Any] code・message と追加情報を合わせた辞書。
        """

        return {"code": self.code, "message": self.message, **self.extra}

"""【API層】エラーの返し方。どのエラーも {code, message} の形にそろえる。

なぜそろえる: フロントが code で分岐して、同時押下で落ちた場合と通常の失敗を区別して表示できるように。
"""

from http import HTTPStatus
from typing import Any

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse

from app.domain.errors import DomainError


def register_error_handlers(app: FastAPI) -> None:
    """エラーの返し方を登録する関数。
    app: FastAPI 登録先のアプリ。
    """

    @app.exception_handler(DomainError)
    async def handle_domain_error(_request: Request, error: DomainError) -> JSONResponse:
        """業務エラーを応答にする関数。
        _request: Request 今のリクエスト（使わない）。
        error: DomainError 起きた業務エラー。
        戻り値: JSONResponse エラーのステータスと本文。
        """

        return JSONResponse(status_code=error.status_code, content=error.build_body())

    @app.exception_handler(RequestValidationError)
    async def handle_validation_error(_request: Request, error: RequestValidationError) -> JSONResponse:
        """入力の検証エラーを応答にする関数。
        _request: Request 今のリクエスト（使わない）。
        error: RequestValidationError 起きた検証エラー。
        戻り値: JSONResponse 422と、誤っている項目の一覧。
        """

        # 入力の検証エラー。どの項目がどう誤りかを返す（秘密情報は含まない）
        details: list[dict[str, Any]] = [
            {"field": ".".join(str(part) for part in item["loc"][1:]), "message": item["msg"]}
            for item in error.errors()
        ]
        return JSONResponse(
            status_code=HTTPStatus.UNPROCESSABLE_ENTITY,
            content={"code": "invalid_request", "message": "入力内容が正しくありません", "errors": details},
        )

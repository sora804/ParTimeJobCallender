"""OpenAPI（API仕様書）に、内部向けの説明が載らないことのテスト。

なぜ必要: FastAPIはAPIの関数のdocstringを仕様書に載せる。`\f` を書き忘れると、引数などの内部向けの説明が公開されるため。
"""

import re

from fastapi import FastAPI

# 内部向けの説明の行頭。「戻り値:」「なぜ:」と「引数名: 型」の形。
INTERNAL_LINE = re.compile(r"^(戻り値|なぜ|[a-z_]+:)", re.MULTILINE)


def collect_descriptions(app: FastAPI) -> dict[str, str]:
    """OpenAPIに載る、APIごとの説明を集める関数。
    app: FastAPI 対象のアプリ。
    戻り値: dict[str, str] "メソッド パス" をキーにした説明。説明がなければ空文字。
    """

    return {
        f"{method.upper()} {path}": operation.get("description", "")
        for path, operations in app.openapi()["paths"].items()
        for method, operation in operations.items()
    }


def test_openapi_excludes_internal_notes(app):
    """OpenAPIに内部向けの説明が載らない。"""

    descriptions = collect_descriptions(app)
    assert descriptions
    leaked = [name for name, text in descriptions.items() if INTERNAL_LINE.search(text) or "\f" in text]
    assert leaked == []


def test_openapi_keeps_user_facing_descriptions(app):
    """OpenAPIに利用者向けの説明は残る。"""

    descriptions = collect_descriptions(app)
    assert "開発用ログイン" in descriptions["POST /auth/dev-login"]
    assert "slot_full" in descriptions["POST /shifts"]

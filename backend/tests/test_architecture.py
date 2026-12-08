"""レイヤードアーキテクチャの依存の向きを守っているかを確かめるテスト。

なぜテストにする: 層の決まりは、コードを足すうちに破られやすい（例: 便利だからとAPI層からDBを直接呼ぶ）。
importを調べて、決まりを破る変更がCIで落ちるようにする。決まりと理由は backend/README.md の「アーキテクチャ」を参照。

上から下へ呼ぶ:  api → services → repositories → infrastructure、 domain はどこからも使われるが何にも依存しない。
"""

import ast
from pathlib import Path

import pytest

APP_DIR = Path(__file__).resolve().parent.parent / "app"

# 層ごとに「importしてはいけないもの」。値は、モジュール名の先頭部分（"app.api" など）。
FORBIDDEN_IMPORTS: dict[str, dict[str, str]] = {
    "domain": {
        "app.api": "ドメインはHTTPを知らない",
        "app.services": "ドメインは上の層に依存しない",
        "app.repositories": "ドメインはDBを知らない",
        "app.infrastructure": "ドメインは外部に依存しない（純粋な関数だけにする）",
        "app.config": "ドメインは設定に依存しない",
        "fastapi": "ドメインはHTTPを知らない",
        "sqlite3": "ドメインはDBを知らない",
        "pydantic": "ドメインはHTTPの入出力の型を知らない",
    },
    "infrastructure": {
        "app.api": "インフラは上の層に依存しない",
        "app.services": "インフラは上の層に依存しない",
        "app.repositories": "インフラは上の層に依存しない",
        "fastapi": "インフラはHTTPを知らない",
    },
    "repositories": {
        "app.api": "リポジトリは上の層に依存しない",
        "app.services": "リポジトリは上の層に依存しない",
        "app.domain.rules": "リポジトリは業務ルールを判定しない（保存と取得だけ）",
        "fastapi": "リポジトリはHTTPを知らない",
        "sqlite3": "リポジトリは sqlite3 を直接使わず、infrastructure.database.Connection を使う",
    },
    "services": {
        "app.api": "サービスはHTTPの層に依存しない",
        "app.config": "サービスは設定を直接読まず、必要な値を引数で受け取る",
        "fastapi": "サービスはHTTPを知らない（エラーは DomainError で表す）",
        "sqlite3": "サービスは sqlite3 を直接使わず、infrastructure.database.Connection を使う",
        "pydantic": "サービスはHTTPの入出力の型を知らない",
    },
    "api": {
        "app.repositories": "API層はDBを直接触らず、services を呼ぶ",
        "sqlite3": "API層はDBを知らない",
    },
}


def collect_imported_modules(path: Path) -> list[str]:
    """ファイルがimportしているモジュール名を、すべて集める関数。
    path: Path 調べるPythonファイル。
    戻り値: list[str] "app.api.schemas" や "fastapi" のようなモジュール名。
    """

    tree = ast.parse(path.read_text(encoding="utf-8"))
    modules: list[str] = []
    for node in ast.walk(tree):
        if isinstance(node, ast.Import):
            modules.extend(alias.name for alias in node.names)
        elif isinstance(node, ast.ImportFrom) and node.module and node.level == 0:
            modules.append(node.module)
            # `from app.repositories import shifts` のように、importした名前もモジュールとして数える
            modules.extend(f"{node.module}.{alias.name}" for alias in node.names)
    return modules


def is_forbidden_module(module: str, forbidden: str) -> bool:
    """モジュール名が、禁止された名前（またはその配下）に当たるか判定する関数。
    module: str importされたモジュール名。
    forbidden: str 禁止された名前（"app.api" など）。
    戻り値: bool 当たればTrue。
    """

    return module == forbidden or module.startswith(forbidden + ".")


def list_layer_files(layer: str) -> list[Path]:
    """層に属するPythonファイルの一覧を返す関数。
    layer: str 層のディレクトリ名。
    戻り値: list[Path] その層のファイル（__init__.py を除く）。
    """

    return sorted(path for path in (APP_DIR / layer).rglob("*.py") if path.name != "__init__.py")


LAYER_FILE_CASES = [(layer, path) for layer in FORBIDDEN_IMPORTS for path in list_layer_files(layer)]


def test_layer_files_are_found():
    """層のファイルが見つかる。"""

    # ファイルが1つも見つからない（ディレクトリ名の変更など）と、下のテストが何も検査せず通ってしまうため
    for layer in FORBIDDEN_IMPORTS:
        assert list_layer_files(layer), f"{layer} 層のファイルが見つかりません"


@pytest.mark.parametrize(
    ("layer", "path"), LAYER_FILE_CASES, ids=[f"{layer}/{path.name}" for layer, path in LAYER_FILE_CASES]
)
def test_no_import_breaks_layer_rules(layer: str, path: Path):
    """層の決まりを破るimportがない。"""

    imported = collect_imported_modules(path)
    violations = [
        f"{path.relative_to(APP_DIR)} が {module} をimportしています: {reason}"
        for module in imported
        for forbidden, reason in FORBIDDEN_IMPORTS[layer].items()
        if is_forbidden_module(module, forbidden)
    ]
    assert violations == []


def test_every_module_belongs_to_a_layer():
    """全モジュールが決まった層のどれかに置かれている。"""

    # app直下に置いてよいのは、組み立て(main)と設定(config)だけ。他は層のディレクトリに置く
    top_level = {path.name for path in APP_DIR.glob("*.py")}
    assert top_level <= {"__init__.py", "main.py", "config.py"}
    layers = {path.name for path in APP_DIR.iterdir() if path.is_dir() and path.name != "__pycache__"}
    assert layers == set(FORBIDDEN_IMPORTS)


def test_checker_detects_violation(tmp_path: Path):
    """検査の仕組み自体が、違反を見つけられる。"""

    # 検査が常に空振りしていないことの確認（違反のあるファイルで、実際に検出される）
    bad_file = tmp_path / "bad.py"
    bad_file.write_text("from app.repositories import shifts\nimport sqlite3\n", encoding="utf-8")
    imported = collect_imported_modules(bad_file)
    assert any(is_forbidden_module(module, "app.repositories") for module in imported)
    assert any(is_forbidden_module(module, "sqlite3") for module in imported)

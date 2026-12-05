"""コードの書き方（CLAUDE.md のルール）のテスト。

なぜテストにする: 次の3つを、手で確認せずに守り続けるため。どれも Ruff では強制されない。
- 関数のdocstringのあとには1行空行を入れる
- 関数名に日本語を使わない（英数字だけにする）
- 関数の引数は3つまで（self・cls は数えない）
"""

import ast
from pathlib import Path

BACKEND_DIR = Path(__file__).resolve().parent.parent
TARGET_DIRS = ("app", "tests")
# 関数に許す引数の最大数。CLAUDE.md の「4つ以上の引数の関数は禁止」による。
MAX_FUNCTION_ARGS = 3
# 引数の数に含めない名前。メソッドの受け取り手で、呼び出し側は渡さないため。
RECEIVER_ARG_NAMES = {"self", "cls"}


def find_missing_blank_lines(source: str) -> list[int]:
    """docstringの直後が「空行ちょうど1行」になっていない関数の行番号を探す関数。

    source: str 調べるPythonのソースコード。
    戻り値: list[int] 条件を満たさない関数の定義の行番号。
    """

    # ブロック: docstringのあとに処理が続く関数だけを調べる
    lines = source.splitlines()
    violations: list[int] = []
    for node in ast.walk(ast.parse(source)):
        if not isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef)) or len(node.body) < 2:
            continue
        first = node.body[0]
        if not (isinstance(first, ast.Expr) and isinstance(first.value, ast.Constant)):
            continue
        if not isinstance(first.value.value, str):
            continue

        # ブロック: 直後の1行が空行で、その次が空行でないことを確認する
        after = lines[first.end_lineno : first.end_lineno + 2]
        if len(after) < 2 or after[0].strip() != "" or after[1].strip() == "":
            violations.append(node.lineno)
    return violations


def find_non_ascii_function_names(source: str) -> list[str]:
    """英数字以外（日本語など）を含む関数名を探す関数。

    source: str 調べるPythonのソースコード。
    戻り値: list[str] 条件を満たさない関数名。
    """

    # ブロック: すべての関数定義の名前を調べる
    return [
        node.name
        for node in ast.walk(ast.parse(source))
        if isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef)) and not node.name.isascii()
    ]


def find_functions_with_too_many_args(source: str) -> list[str]:
    """引数が MAX_FUNCTION_ARGS より多い関数名を探す関数。
    source: str 調べるPythonのソースコード。
    戻り値: list[str] 条件を満たさない関数名。
    """

    # ブロック: すべての関数定義で、self・cls を除いた引数を数える
    violations: list[str] = []
    for node in ast.walk(ast.parse(source)):
        if not isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef)):
            continue
        arguments = node.args
        all_args = [*arguments.posonlyargs, *arguments.args, *arguments.kwonlyargs, arguments.vararg, arguments.kwarg]
        arg_names = [arg.arg for arg in all_args if arg is not None and arg.arg not in RECEIVER_ARG_NAMES]
        if len(arg_names) > MAX_FUNCTION_ARGS:
            violations.append(node.name)
    return violations


def iter_backend_sources() -> list[tuple[Path, str]]:
    """backendの app と tests にあるPythonファイルを読み込む関数。

    戻り値: list[tuple[Path, str]] ファイルのパスと中身の組。
    """

    # ブロック: 対象のフォルダから .py ファイルを集める
    return [
        (path, path.read_text(encoding="utf-8"))
        for target in TARGET_DIRS
        for path in sorted((BACKEND_DIR / target).rglob("*.py"))
    ]


def test_one_blank_line_has_no_violation():
    """空行1行なら違反なし。"""

    source = 'def f():\n    """説明。"""\n\n    return 1\n'
    assert find_missing_blank_lines(source) == []


def test_no_blank_line_is_violation():
    """空行が無いと違反。"""

    source = 'def f():\n    """説明。"""\n    return 1\n'
    assert find_missing_blank_lines(source) == [1]


def test_two_blank_lines_is_violation():
    """空行が2行でも違反。"""

    source = 'def f():\n    """説明。"""\n\n\n    return 1\n'
    assert find_missing_blank_lines(source) == [1]


def test_docstring_only_function_is_skipped():
    """docstringだけの関数は対象外。"""

    source = 'def f():\n    """説明。"""\n'
    assert find_missing_blank_lines(source) == []


def test_all_backend_functions_follow_rule():
    """backendの全関数がルールを守っている。"""

    violations = [
        f"{path.relative_to(BACKEND_DIR)}:{line}"
        for path, source in iter_backend_sources()
        for line in find_missing_blank_lines(source)
    ]
    assert violations == []


def test_ascii_function_name_is_allowed():
    """英数字だけの関数名は違反にならない。"""

    assert find_non_ascii_function_names("def check_name():\n    pass\n") == []


def test_japanese_function_name_is_violation():
    """日本語を含む関数名は違反になる。"""

    assert find_non_ascii_function_names("def test_日本語():\n    pass\n") == ["test_日本語"]


def test_all_backend_function_names_are_ascii():
    """backendの全関数名が英数字だけになっている。"""

    violations = [
        f"{path.relative_to(BACKEND_DIR)}:{name}"
        for path, source in iter_backend_sources()
        for name in find_non_ascii_function_names(source)
    ]
    assert violations == []


def test_three_args_is_allowed():
    """引数が3つなら違反にならない。"""

    assert find_functions_with_too_many_args("def f(a, b, c):\n    pass\n") == []


def test_self_is_not_counted():
    """メソッドの self は数えない。"""

    assert find_functions_with_too_many_args("class C:\n    def f(self, a, b, c):\n        pass\n") == []


def test_four_args_is_violation():
    """引数が4つなら違反になる。"""

    assert find_functions_with_too_many_args("def f(a, b, c, d):\n    pass\n") == ["f"]


def test_keyword_only_and_variadic_args_are_counted():
    """キーワード専用の引数や *args・**kwargs も数える。"""

    assert find_functions_with_too_many_args("def f(a, *args, b, **kwargs):\n    pass\n") == ["f"]


def test_all_backend_functions_have_at_most_three_args():
    """backendの全関数の引数が3つまでになっている。"""

    violations = [
        f"{path.relative_to(BACKEND_DIR)}:{name}"
        for path, source in iter_backend_sources()
        for name in find_functions_with_too_many_args(source)
    ]
    assert violations == []

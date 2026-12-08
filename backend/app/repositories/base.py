"""【リポジトリ層】共通部品。"""

# !!!!!!!!!!!!!!!!!!!!!!!
# todo:any型は何とかしたい！
# !!!!!!!!!!!!!!!!!!!!!!!

from typing import Any

Row = dict[str, Any]


def convert_to_dict(row: Any | None) -> Row | None:
    """DBの1行（sqlite3.Row）を辞書にする関数。
    なぜ引数を Any にする: リポジトリ層が sqlite3 を直接importしない決まりのため（tests/test_architecture.py）。
    row: Any | None 変換する行。
    戻り値: dict | None 辞書。行が無ければ None。
    """

    return dict(row) if row is not None else None


def convert_to_dicts(rows: list[Any]) -> list[Row]:
    """DBの複数行（sqlite3.Row）を辞書の一覧にする関数。
    なぜ共通化: 一覧を返すリポジトリ関数のすべてで、同じ変換を書いていたため。
    rows: list[Any] 変換する行の一覧。
    戻り値: list[dict] 辞書の一覧。
    """

    return [dict(row) for row in rows]

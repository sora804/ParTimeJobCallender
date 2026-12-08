"""リポジトリ層の共通部品の単体テスト。"""

from app.repositories.base import convert_to_dict, convert_to_dicts


class TestToDicts:
    def test_converts_each_row(self):
        """1行ずつ辞書に変換する。"""

        rows = [{"email": "a@gmail.com"}, {"email": "b@gmail.com"}]
        assert convert_to_dicts(rows) == [{"email": "a@gmail.com"}, {"email": "b@gmail.com"}]

    def test_empty_rows_is_empty_list(self):
        """行が無ければ空の一覧。"""

        assert convert_to_dicts([]) == []


class TestToDict:
    def test_converts_row(self):
        """1行を辞書に変換する。"""

        assert convert_to_dict({"email": "a@gmail.com"}) == {"email": "a@gmail.com"}

    def test_none_is_none(self):
        """行が無ければ None。"""

        assert convert_to_dict(None) is None

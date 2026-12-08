"""業務上のエラー（DomainError）の単体テスト。"""

from app.domain.errors import DomainError


class TestDomainError:
    def test_body_has_code_and_message_without_extra(self):
        """追加情報を付けなければ、本文は code と message だけ。"""

        error = DomainError(409, "slot_full", "満員です")
        assert error.build_body() == {"code": "slot_full", "message": "満員です"}

    def test_with_extra_adds_to_body_and_returns_same_error(self):
        """add_extra で付けた追加情報が本文に入り、同じエラーがそのまま返る。"""

        error = DomainError(409, "slot_full", "満員です")
        assert error.add_extra({"alternatives": ["2026-11-25-dinner"]}) is error
        assert error.build_body() == {"code": "slot_full", "message": "満員です", "alternatives": ["2026-11-25-dinner"]}

    def test_with_extra_twice_merges_and_overwrites_same_key(self):
        """2回付けると合わさり、同じキーは後の値で上書きされる。"""

        error = DomainError(409, "slot_blocked", "押せません").add_extra({"reason": "sunday", "note": "a"})
        error.add_extra({"reason": "full"})
        assert error.extra == {"reason": "full", "note": "a"}

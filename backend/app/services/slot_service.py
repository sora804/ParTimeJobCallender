"""【サービス層】枠（日付 × ランチ/ディナー）の業務処理。

枠の上限人数、営業しない日、月の枠の一覧（残枠と押せない理由）、管理者による上限人数の変更。
"""

import calendar
from collections import Counter
from datetime import date, timedelta
from http import HTTPStatus
from typing import Any

from app.domain.errors import DomainError
from app.domain.rules import (
    DEFAULT_SLOT_CAPACITY,
    SLOT_KINDS_IN_ORDER,
    SUBMISSION_OPENS_DAYS_BEFORE,
    SlotKey,
    SlotOccupancy,
    SubmitCondition,
    build_slot_key,
    get_block_reason,
    split_slot_key,
)
from app.infrastructure.database import Connection, locked_write_transaction
from app.repositories import capacities as capacity_repository
from app.repositories import closed_days as closed_day_repository
from app.repositories import shifts as shift_repository
from app.services.request_context import RequestContext


def get_max_capacity(connection: Connection, slot_key: str) -> int:
    """枠の上限人数を返す関数。変更されていなければ初期値。
    connection: Connection DB接続。
    slot_key: str 枠のキー。
    戻り値: int 上限人数。
    """

    capacity_overrides = capacity_repository.get_capacity_overrides(connection, [slot_key])
    return capacity_overrides.get(slot_key, DEFAULT_SLOT_CAPACITY)


def get_closed_dates(connection: Connection) -> set[str]:
    """営業しない日の日付の集合を返す関数。
    connection: Connection DB接続。
    戻り値: set[str] "YYYY-MM-DD" の集合。
    """

    return {closed_day["date"] for closed_day in closed_day_repository.list_closed_days(connection)}
    # todo:list_closed_day　はどの期間で取り出すか検討


def get_submit_condition(context: RequestContext) -> SubmitCondition:
    """どの枠にも共通する、提出できるかの判定条件を作る関数。
    なぜ共通化: 提出・空き枠の検索・月の一覧のすべてで、同じ条件を作るため。
    context: RequestContext DB接続と現在時刻。
    戻り値: SubmitCondition 現在時刻と、営業しない日の集合。
    """

    return SubmitCondition(now=context.now, closed_dates=get_closed_dates(context.connection))


def get_slot_occupancy(connection: Connection, slot_key: str) -> SlotOccupancy:
    """枠1つ分の確定人数と上限人数を取得する関数。
    connection: Connection DB接続。
    slot_key: str 枠のキー。
    戻り値: SlotOccupancy 確定人数と上限人数。
    """

    return SlotOccupancy(
        confirmed_count=shift_repository.count_shifts_in_slot(connection, slot_key),
        capacity=get_max_capacity(connection, slot_key),
    )


# todo:続き
def _is_open_slot(connection: Connection, slot_key: SlotKey, condition: SubmitCondition) -> bool:
    """枠が提出できる状態か判定する関数。
    connection: Connection DB接続。
    slot_key: SlotKey 調べる枠のキー。
    condition: SubmitCondition 現在時刻と、営業しない日の集合。
    戻り値: bool 提出できるならTrue。
    """

    # ブロック: 確定人数と上限人数を取得して、提出できない理由が無いか判定する
    # todo:not good name below. so repair
    block_reason = get_block_reason(slot_key, condition, get_slot_occupancy(connection, slot_key))
    return block_reason is None


def find_open_slot_keys(context: RequestContext, max_slot_count: int) -> list[SlotKey]:
    """今日から先で、空きのある枠を日付順に探す関数。満員で落ちた人へ別日を案内するために使う。
    context: RequestContext DB接続と現在時刻。
    max_slot_count: int 最大何件探すか。
    戻り値: list[SlotKey] 空きのある枠のキー。
    """

    # ブロック: 受付開始の範囲（今日から7日先まで）の枠を、日付順・ランチ→ディナーの順に作る
    candidate_keys = [
        build_slot_key(context.now.date() + timedelta(days=day_offset), slot_kind)
        for day_offset in range(SUBMISSION_OPENS_DAYS_BEFORE + 1)
        for slot_kind in SLOT_KINDS_IN_ORDER
    ]

    # ブロック: 空いている枠に絞って、先頭から必要な件数を返す
    condition = get_submit_condition(context)
    open_slot_keys = [key for key in candidate_keys if _is_open_slot(context.connection, key, condition)]
    return open_slot_keys[:max_slot_count]


def _build_month_slot_keys(first_date: date, days_in_month: int) -> list[SlotKey]:
    """月の全日 × ランチ・ディナーの枠のキーを作る関数。
    first_date: date 月の初日。
    days_in_month: int 月の日数。
    戻り値: list[SlotKey] 日付順・ランチ→ディナー順の枠のキー。
    """

    # ブロック: 初日から1日ずつ進めて、日ごとに各枠のキーを作る
    return [
        build_slot_key(first_date + timedelta(days=offset), slot_kind)
        for offset in range(days_in_month)
        for slot_kind in SLOT_KINDS_IN_ORDER
    ]


def _count_confirmed_by_slot_key(connection: Connection, first_date: date, next_month_first: date) -> Counter[str]:
    """期間内の確定人数を、枠ごとに数える関数。
    connection: Connection DB接続。
    first_date: date 期間の初日（含む）。
    next_month_first: date 期間の終わりの翌日（含まない）。
    戻り値: Counter[str] 枠のキーごとの確定人数。シフトが無い枠のキーを引くと0。
    """

    # ブロック: 期間内のシフトをまとめて取得して、枠のキーごとに数える
    shifts = shift_repository.list_shifts_in_range(connection, first_date.isoformat(), next_month_first.isoformat())
    return Counter(shift["slot_key"] for shift in shifts)


def _build_slot_info(slot_key: SlotKey, occupancy: SlotOccupancy, condition: SubmitCondition) -> dict[str, Any]:
    """枠1つ分の表示用の情報を組み立てる関数。
    slot_key: SlotKey 枠のキー。
    occupancy: SlotOccupancy 確定人数と上限人数。
    condition: SubmitCondition 現在時刻と、営業しない日の集合。
    戻り値: dict 枠のキー・日付・種類・上限・確定人数・押せない理由。
    """

    # ブロック: 枠のキーを日付と種類に分け、押せない理由を判定して辞書にする
    slot_date, slot_kind = split_slot_key(slot_key)
    return {
        "slot_key": slot_key,
        "date": slot_date,
        "kind": slot_kind,
        "capacity": occupancy.capacity,
        "confirmed_count": occupancy.confirmed_count,
        "blocked_reason": get_block_reason(slot_key, condition, occupancy),
    }


def list_month_slots(context: RequestContext, month: str) -> list[dict[str, Any]]:
    """月の枠の一覧を作る関数。残枠と、押せる/押せないの状態を含む。
    なぜサーバーで判定して返す: 受付ルールの判定を1か所に持ち、フロントはその結果を表示するだけにできるため。
    context: RequestContext DB接続と現在時刻。
    month: str "YYYY-MM" 形式の月。
    戻り値: list[dict] その月の全日 × ランチ・ディナーの枠。
    """

    # ブロック: 月の範囲と、その月の枠のキーを作る
    first_date = date.fromisoformat(f"{month}-01")
    _, days_in_month = calendar.monthrange(first_date.year, first_date.month)
    next_month_first = first_date + timedelta(days=days_in_month)
    all_slot_keys = _build_month_slot_keys(first_date, days_in_month)

    # ブロック: 判定に使う確定人数・営業しない日・上限の変更をまとめて取得する（枠ごとにDBへ行かない）
    confirmed_counts = _count_confirmed_by_slot_key(context.connection, first_date, next_month_first)
    condition = get_submit_condition(context)
    capacity_overrides = capacity_repository.get_capacity_overrides(context.connection, all_slot_keys)

    # ブロック: 枠ごとの情報を組み立てて返す
    return [
        _build_slot_info(
            slot_key,
            SlotOccupancy(confirmed_counts[slot_key], capacity_overrides.get(slot_key, DEFAULT_SLOT_CAPACITY)),
            condition,
        )
        for slot_key in all_slot_keys
    ]


def set_slot_capacity(connection: Connection, slot_key: str, capacity: int) -> int:
    """管理者が枠の上限人数を変更する関数。確定済み人数未満にはできない。
    確認と保存を1つのトランザクションにして、確認後に誰かが提出して食い違うのを防ぐ。
    connection: Connection DB接続。
    slot_key: str 枠のキー。形式が正しくなければ DomainError(422)。
    capacity: int 新しい上限人数。
    戻り値: int 変更後の上限人数。
    """

    # ブロック: 枠のキーの形式を確認する（URLのパラメータは自動では検証されないため）
    try:
        split_slot_key(SlotKey(slot_key))
    except ValueError as error:
        raise DomainError(
            HTTPStatus.UNPROCESSABLE_ENTITY, "invalid_slot_key", "枠のキーの形式が正しくありません"
        ) from error

    # ブロック: 確定済み人数を下回らないことを確認して、保存する
    with locked_write_transaction(connection):
        confirmed_count = shift_repository.count_shifts_in_slot(connection, slot_key)
        if capacity < confirmed_count:
            raise DomainError(
                HTTPStatus.CONFLICT,
                "capacity_below_confirmed",
                f"確定済みが{confirmed_count}人のため、それ未満にはできません",
            )
        capacity_repository.upsert_capacity(connection, slot_key, capacity)
    return capacity

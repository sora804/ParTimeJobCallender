"""【サービス層】枠（日付 × ランチ/ディナー）の業務処理。

枠の上限人数、営業しない日、月の枠の一覧（残枠と押せない理由）、管理者による上限人数の変更。
"""

import calendar
from collections import Counter
from datetime import date, datetime, timedelta
from typing import Any, NamedTuple

from app.domain.errors import DomainError
from app.domain.rules import (
    DEFAULT_MAX_SLOT_STAFF,
    SLOT_TIMES_KINDS,
    SUBMITABLE_DAYS,
    SlotKey,
    build_slot_key,
    get_block_reason,
    split_slot_key,
)
from app.infrastructure.database import Connection, immediate_transaction
from app.repositories import capacities as capacity_repository
from app.repositories import closed_days as closed_day_repository
from app.repositories import shifts as shift_repository


def get_max_capacity(connection: Connection, slot_key: str) -> int:
    """枠の上限人数を返す関数。変更されていなければ初期値。
    connection: Connection DB接続。
    slot_key: str 枠のキー。
    戻り値: int 上限人数。
    """

    overFromDefault = capacity_repository.get_capacity_overrides(connection, [slot_key])
    return overFromDefault.get(slot_key, DEFAULT_MAX_SLOT_STAFF)


def get_closed_dates(connection: Connection) -> set[str]:
    """営業しない日の日付の集合を返す関数。
    connection: Connection DB接続。
    戻り値: set[str] "YYYY-MM-DD" の集合。
    """

    return {closed_day["date"] for closed_day in closed_day_repository.list_closed_days(connection)}
    # todo:list_closed_day　はどの期間で取り出すか検討


# どの枠にも共通する、提出できるかの判定条件。
# なぜまとめる: _is_open_slot の引数を減らし、枠ごとに変わる値（slot_key）と共通の値を分けて読めるようにするため。
class SubmitCondition(NamedTuple):
    now: datetime
    closed_dates: set[str]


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
    block_reason = get_block_reason(
        slot_key,
        condition.now,
        condition.closed_dates,
        shift_repository.count_shifts_in_slot(connection, slot_key),
        get_max_capacity(connection, slot_key),
    )
    return block_reason is None


def find_open_slot_keys(connection: Connection, now: datetime, max_pull_item: int) -> list[SlotKey]:
    """今日から先で、空きのある枠を日付順に探す関数。満員で落ちた人へ別日を案内するために使う。
    connection: Connection DB接続。
    now: datetime 現在時刻。
    max_pull_item: int 最大何件探すか。
    戻り値: list[SlotKey] 空きのある枠のキー。
    """

    # ブロック: 受付開始の範囲（今日から7日先まで）の枠を、日付順・ランチ→ディナーの順に作る
    candidate_keys = [
        build_slot_key(now.date() + timedelta(days=day_offset), slot_kind)
        for day_offset in range(SUBMITABLE_DAYS + 1)
        for slot_kind in SLOT_TIMES_KINDS
    ]

    # ブロック: 空いている枠に絞って、先頭から必要な件数を返す
    condition = SubmitCondition(now=now, closed_dates=get_closed_dates(connection))
    pulled_item_keys = [key for key in candidate_keys if _is_open_slot(connection, key, condition)]
    return pulled_item_keys[:max_pull_item]


def _build_month_slot_keys(first_date: date, last_day: int) -> list[SlotKey]:
    """月の全日 × ランチ・ディナーの枠のキーを作る関数。
    first_date: date 月の初日。
    last_day: int 月の日数。
    戻り値: list[SlotKey] 日付順・ランチ→ディナー順の枠のキー。
    """

    # ブロック: 初日から1日ずつ進めて、日ごとに各枠のキーを作る
    return [
        build_slot_key(first_date + timedelta(days=offset), slot_kind)
        for offset in range(last_day)
        for slot_kind in SLOT_TIMES_KINDS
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


def _build_slot_info(
    slot_key: SlotKey, confirmed_count: int, capacity: int, condition: SubmitCondition
) -> dict[str, Any]:
    """枠1つ分の表示用の情報を組み立てる関数。
    slot_key: SlotKey 枠のキー。
    confirmed_count: int 確定人数。
    capacity: int 上限人数。
    condition: SubmitCondition 現在時刻と、営業しない日の集合。
    戻り値: dict 枠のキー・日付・種類・上限・確定人数・押せない理由。
    """

    # ブロック: 枠のキーを日付と種類に分け、押せない理由を判定して辞書にする
    slot_date, slot_kind = split_slot_key(slot_key)
    return {
        "slot_key": slot_key,
        "date": slot_date,
        "kind": slot_kind,
        "capacity": capacity,
        "confirmed_count": confirmed_count,
        "blocked_reason": get_block_reason(slot_key, condition.now, condition.closed_dates, confirmed_count, capacity),
    }


def list_month_slots(connection: Connection, now: datetime, month: str) -> list[dict[str, Any]]:
    """月の枠の一覧を作る関数。残枠と、押せる/押せないの状態を含む。
    なぜサーバーで判定して返す: 受付ルールの判定を1か所に持ち、フロントはその結果を表示するだけにできるため。
    connection: Connection DB接続。
    now: datetime 現在時刻。
    month: str "YYYY-MM" 形式の月。
    戻り値: list[dict] その月の全日 × ランチ・ディナーの枠。
    """

    # ブロック: 月の範囲と、その月の枠のキーを作る
    year, month_number = int(month[:4]), int(month[5:])
    last_day = calendar.monthrange(year, month_number)[1]
    first_date = date(year, month_number, 1)
    next_month_first = first_date + timedelta(days=last_day)
    all_slot_keys = _build_month_slot_keys(first_date, last_day)

    # ブロック: 判定に使う確定人数・営業しない日・上限の変更をまとめて取得する（枠ごとにDBへ行かない）
    confirmed_counts = _count_confirmed_by_slot_key(connection, first_date, next_month_first)
    condition = SubmitCondition(now=now, closed_dates=get_closed_dates(connection))
    capacity_overrides = capacity_repository.get_capacity_overrides(connection, all_slot_keys)

    # ブロック: 枠ごとの情報を組み立てて返す
    return [
        _build_slot_info(
            slot_key,
            confirmed_counts[slot_key],
            capacity_overrides.get(slot_key, DEFAULT_MAX_SLOT_STAFF),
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
        raise DomainError(422, "invalid_slot_key", "枠のキーの形式が正しくありません") from error

    # ブロック: 確定済み人数を下回らないことを確認して、保存する
    with immediate_transaction(connection):
        confirmed_count = shift_repository.count_shifts_in_slot(connection, slot_key)
        if capacity < confirmed_count:
            raise DomainError(
                409,
                "capacity_below_confirmed",
                f"確定済みが{confirmed_count}人のため、それ未満にはできません",
            )
        capacity_repository.upsert_capacity(connection, slot_key, capacity)
    return capacity

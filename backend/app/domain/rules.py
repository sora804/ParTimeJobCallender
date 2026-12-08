"""【ドメイン層】受付ルール。出典は backend/README.md の「業務ルール」。

押せるか・押せない理由の判定は、ここ1か所だけが持つ（フロントはGET /slotsの結果を表示するだけ）。
このファイルは外部（DB・HTTP・設定）に依存しない純粋な関数だけにする。そのため、日時を引数で受け取る。
時刻はすべて日本時間で扱う。店の営業日・期限が日本時間で決まっているため。
"""

from datetime import date, datetime, time, timedelta
from typing import Literal, NamedTuple, NewType, cast
from zoneinfo import ZoneInfo

JST = ZoneInfo("Asia/Tokyo")

# 枠の上限人数の初期値。管理画面で枠ごとに変更できる。
DEFAULT_SLOT_CAPACITY = 3
# 受付開始は、シフト日の何日前からか。
SUBMISSION_OPENS_DAYS_BEFORE = 7

# 店長・管理人のロール名。権限の確認と削除の禁止で同じ値を使うため。
MANAGER_ROLE = "manager"

# 利用できるメールアドレスの末尾。Googleアカウントのうち、個人の@gmail.comのみ使う（要件定義）。
ALLOWED_EMAIL_SUFFIX = "@gmail.com"

# date.weekday() で日曜を表す値（月曜=0）。日曜は常に休みのため。
SUNDAY_WEEKDAY = 6
# ランチの提出期限は当日0時（=前日24時）、ディナーは当日15時（要件定義）。
LUNCH_DEADLINE_TIME = time(0, 0)
DINNER_DEADLINE_TIME = time(15, 0)
# 受付開始の時刻。開始日の0時から受け付ける。
OPENING_TIME_OF_DAY = time(0, 0)
# 枠のキー "YYYY-MM-DD-kind" の、日付部分の長さと、種類の始まる位置（日付 + "-" の次）。
SLOT_DATE_LENGTH = len("YYYY-MM-DD")
SLOT_KIND_START_INDEX = SLOT_DATE_LENGTH + 1

# 押せない理由。フロントの BlockReason と同じ文字列にそろえる。
BLOCK_REASON_SUNDAY = "sunday"
BLOCK_REASON_CLOSED_DAY = "closed_day"
BLOCK_REASON_BEFORE_OPEN = "before_open"
BLOCK_REASON_AFTER_DEADLINE = "after_deadline"
BLOCK_REASON_FULL = "full"

BLOCK_REASON_MESSAGES = {
    BLOCK_REASON_SUNDAY: "日曜は休みです",
    BLOCK_REASON_CLOSED_DAY: "営業しない日です",
    BLOCK_REASON_BEFORE_OPEN: "まだ受付が始まっていません",
    BLOCK_REASON_AFTER_DEADLINE: "提出期限を過ぎています",
    BLOCK_REASON_FULL: "すでに枠が埋まっていました。別の日を選んでください",
}

# ---------------------------------------------------------
# 型定義
# --------------------------------------------------------

# 枠のキー（例: "2026-12-01-lunch"）。他の文字列との渡し間違いを型チェックで見つけるための型。
# 型を付けるだけで、実行時の形式確認はしない（確認は split_slot_key が行う）。
SlotKey = NewType("SlotKey", str)
# ランチかディナーか。使える値を型で限定する。
LunchOrDinner = Literal["lunch", "dinner"]
SLOT_KINDS_IN_ORDER: tuple[LunchOrDinner, ...] = ("lunch", "dinner")


# どの枠にも共通する、提出できるかの判定条件。
# なぜまとめる: 枠ごとに変わる値（枠のキー・人数）と、共通の値を分けて渡せるようにし、引数を減らすため。
# now: datetime 現在時刻。
# closed_dates: set[str] 営業しない日（"YYYY-MM-DD"）の集合。
class SubmitCondition(NamedTuple):
    now: datetime
    closed_dates: set[str]


# 枠1つ分の埋まり具合。満員かどうかの判定に使う。
# confirmed_count: int その枠の確定済み人数。
# capacity: int その枠の上限人数。
class SlotOccupancy(NamedTuple):
    confirmed_count: int
    capacity: int


def normalize_email(email: str) -> str:
    """メールアドレスを、比較できる形（前後の空白を除き、小文字）にそろえる関数。
    なぜそろえる: 大文字小文字や空白の違いで、同じ人が別人扱いになるのを防ぐため。
    email: str 入力されたメールアドレス。
    戻り値: str そろえた後のメールアドレス。
    """

    return email.strip().lower()


def is_allowed_email(email: str) -> bool:
    """利用できるメールアドレスか判定する関数。@gmail.com で終わり、@の前が空でないこと。
    email: str そろえた後のメールアドレス。
    戻り値: bool 利用できるならTrue。
    """

    return email.endswith(ALLOWED_EMAIL_SUFFIX) and len(email) > len(ALLOWED_EMAIL_SUFFIX)


def get_now_jst() -> datetime:
    """現在の日本時間を返す関数。
    戻り値: datetime タイムゾーン付きの現在時刻。
    """

    return datetime.now(JST)


def build_slot_key(slot_date: date, slot_lunch_or_dinner: LunchOrDinner) -> SlotKey:
    """枠のキーを作る関数。
    slot_date: date シフトの日付。
    slot_lunch_or_dinner: LunchOrDinner "lunch" か "dinner"。
    戻り値: SlotKey "2026-12-01-lunch" の形のキー。
    """

    return SlotKey(f"{slot_date.isoformat()}-{slot_lunch_or_dinner}")


def split_slot_key(slot_key: SlotKey) -> tuple[date, LunchOrDinner]:
    """枠のキーを日付と時間帯に分解する関数。形式が正しくなければ ValueError。
    slot_key: SlotKey "YYYY-MM-DD-lunch" の形のキー。
    戻り値: tuple[date, LunchOrDinner] 日付と、時間帯。
    """

    # ブロック: 長さと種類を確認する（"YYYY-MM-DD" の10文字 + "-" + 種類）
    if len(slot_key) <= SLOT_KIND_START_INDEX or slot_key[SLOT_DATE_LENGTH] != "-":
        raise ValueError(f"枠のキーの形式が正しくありません: {slot_key}")
    slot_kind = slot_key[SLOT_KIND_START_INDEX:]
    if slot_kind not in SLOT_KINDS_IN_ORDER:
        raise ValueError(f"枠のlunchOrDinnerが正しくありません: {slot_kind}")

    # ブロック: 日付として正しいか確認する（2月30日などを弾く）
    return date.fromisoformat(slot_key[:SLOT_DATE_LENGTH]), cast(LunchOrDinner, slot_kind)


def get_submission_deadline(slot_key: SlotKey) -> datetime:
    """枠の提出期限を求める関数。ランチは前日24時（=当日0時）、ディナーは当日15時。
    slot_key: SlotKey 枠のキー。
    戻り値: datetime 提出期限（日本時間）。
    """

    slot_date, slot_kind = split_slot_key(slot_key)
    if slot_kind == "lunch":
        return datetime.combine(slot_date, LUNCH_DEADLINE_TIME, tzinfo=JST)
    return datetime.combine(slot_date, DINNER_DEADLINE_TIME, tzinfo=JST)


def get_opening_time(slot_key: SlotKey) -> datetime:
    """枠の受付開始日時を求める関数。シフト日の1週間前の0時。
    slot_key: SlotKey 枠のキー。
    戻り値: datetime 受付開始（日本時間）。
    """

    slot_date, _ = split_slot_key(slot_key)
    opening_date = slot_date - timedelta(days=SUBMISSION_OPENS_DAYS_BEFORE)
    return datetime.combine(opening_date, OPENING_TIME_OF_DAY, tzinfo=JST)


def is_past_deadline(slot_key: SlotKey, now: datetime) -> bool:
    """提出期限を過ぎているか判定する関数。変更・キャンセルの可否に使う。
    slot_key: SlotKey 枠のキー。
    now: datetime 現在時刻。
    戻り値: bool 期限ちょうど以降ならTrue。
    """

    return now >= get_submission_deadline(slot_key)


def get_block_reason(slot_key: SlotKey, condition: SubmitCondition, occupancy: SlotOccupancy) -> str | None:
    """枠が押せない理由を判定する関数。順番は、日曜→営業しない日→受付前→期限後→満員。
    slot_key: SlotKey 枠のキー。
    condition: SubmitCondition 現在時刻と、営業しない日の集合。
    occupancy: SlotOccupancy その枠の確定済み人数と上限人数。
    戻り値: str | None　押せない理由 OR 押せる場合None。
    """

    slot_date, _ = split_slot_key(slot_key)

    # ブロック: 日曜・営業しない日は常に押せない（日曜は設定不要で固定）
    if slot_date.weekday() == SUNDAY_WEEKDAY:
        return BLOCK_REASON_SUNDAY
    if slot_date.isoformat() in condition.closed_dates:
        return BLOCK_REASON_CLOSED_DAY

    # ブロック: 受付期間の外は押せない
    if condition.now < get_opening_time(slot_key):
        return BLOCK_REASON_BEFORE_OPEN
    if condition.now >= get_submission_deadline(slot_key):
        return BLOCK_REASON_AFTER_DEADLINE

    # ブロック: 満員なら押せない
    if occupancy.confirmed_count >= occupancy.capacity:
        return BLOCK_REASON_FULL
    return None

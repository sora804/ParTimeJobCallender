// 受付ルールのうち、画面の表示に必要な部分だけ。
// なぜ縮めた: 押せるか・押せない理由の判定はサーバー(GET /slots の blocked_reason)が行い、フロントはその結果を表示する。
// 同じ判定を二重に持つと食い違うため、判定は1か所（backend/app/domain/rules.py）に寄せた。
// ここに残すのは、枠のキーの扱い、表示名、時間入力の初期値、変更・キャンセルのボタンを無効にするための期限判定だけ。

import type { BlockReason, Role, ShiftTimes, SlotKind } from "./types";

/** 1日の枠の種類を、表示する順（ランチ→ディナー）に並べたもの。 */
export const SLOT_KINDS_IN_ORDER: SlotKind[] = ["lunch", "dinner"];

/** 枠のキー "YYYY-MM-DD-kind" の、日付部分の長さ。 */
const SLOT_DATE_LENGTH = "YYYY-MM-DD".length;
/** 枠のキーで、種類が始まる位置（日付 + "-" の次）。 */
const SLOT_KIND_START_INDEX = SLOT_DATE_LENGTH + 1;

/** ランチの提出期限の時（当日0時 = 前日24時）。 */
const LUNCH_DEADLINE_HOUR = 0;
/** ディナーの提出期限の時（当日15時）。 */
const DINNER_DEADLINE_HOUR = 15;

/** 枠の種類の表示名。 */
export const SLOT_KIND_LABELS: Record<SlotKind, string> = {
  lunch: "ランチ",
  dinner: "ディナー",
};

/** 枠の種類の、カレンダーのセルに出す短い表示名。 */
export const SLOT_KIND_SHORT_LABELS: Record<SlotKind, string> = {
  lunch: "昼",
  dinner: "夜",
};

/** 役割の表示名。店長と管理人は同じ権限のため、まとめて表示する。 */
export const ROLE_LABELS: Record<Role, string> = {
  worker: "バイト",
  manager: "店長・管理人",
};

/** 枠の種類ごとの、時間入力の初期値。（仮の値。実際の営業時間は未確認） */
export const DEFAULT_TIMES: Record<SlotKind, { start: string; end: string }> = {
  lunch: { start: "11:00", end: "15:00" },
  dinner: { start: "17:00", end: "22:00" },
};

/** 時間の入力欄を使う前の、空の値。提出画面と変更画面で共通。 */
export const EMPTY_TIMES: ShiftTimes = { start_time: "", end_time: "", note: "" };

/** 押せない理由の表示文言。 */
export const BLOCK_REASON_LABELS: Record<BlockReason, string> = {
  sunday: "日曜は休みです",
  closed_day: "営業しない日です",
  before_open: "まだ受付が始まっていません",
  after_deadline: "提出期限を過ぎています",
  full: "満員です",
};

// 枠のキーを作る関数。
// dateKey: string "YYYY-MM-DD"。
// slotKind: SlotKind lunch か dinner。
// 戻り値: string "YYYY-MM-DD-lunch" のような枠のキー。
export function buildSlotKey(dateKey: string, slotKind: SlotKind): string {
  return `${dateKey}-${slotKind}`;
}

// 枠のキーを日付と種類に分解する関数。
// slotKey: string "YYYY-MM-DD-lunch" 形式。
// 戻り値: { dateKey: string; slotKind: SlotKind } 分解した結果。
export function splitSlotKey(slotKey: string): { dateKey: string; slotKind: SlotKind } {
  // ブロック: 先頭が日付、"-" の次から末尾までが種類
  return {
    dateKey: slotKey.slice(0, SLOT_DATE_LENGTH),
    slotKind: slotKey.slice(SLOT_KIND_START_INDEX) as SlotKind,
  };
}

// 枠の提出期限を求める関数。ランチは前日24時（=当日0時）、ディナーは当日15時。
// なぜ残す: 変更・キャンセルのボタンを無効にする表示のため。実際に拒否するのはサーバー。
// slotKey: string 枠のキー。
// 戻り値: Date 提出期限の日時（ブラウザのローカル時刻）。
export function getSubmissionDeadline(slotKey: string): Date {
  // ブロック: 種類ごとに期限の時を変える
  const { dateKey, slotKind } = splitSlotKey(slotKey);
  const [year, month, day] = dateKey.split("-").map(Number);
  const deadlineHour = slotKind === "lunch" ? LUNCH_DEADLINE_HOUR : DINNER_DEADLINE_HOUR;
  return new Date(year, month - 1, day, deadlineHour);
}

// 提出期限を過ぎているかを判定する関数。変更・キャンセルのボタンの有効・無効に使う。
// slotKey: string 枠のキー。
// now: Date 現在時刻。
// 戻り値: boolean 期限後ならtrue。
export function isPastSubmissionDeadline(slotKey: string, now: Date): boolean {
  return now >= getSubmissionDeadline(slotKey);
}

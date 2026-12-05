// 枠の状態（GET /slots の結果）から、画面に出す表示を作る関数。
// なぜ画面から分ける: 表示の決め方を、描画と切り離して単体テストできるようにするため。
// 押せるか・押せない理由の判定そのものはサーバーが行う。ここは結果を表示用に読み替えるだけ。

import { BLOCK_REASON_LABELS, buildSlotKey, SLOT_KIND_SHORT_LABELS, SLOT_KINDS_IN_ORDER } from "./rules";
import type { Slot } from "./types";

/** 月カレンダーの1日分のセルに表示する情報。 */
export type CalendarCellInfo = {
  /** 押せる枠が1つでもあれば true。false ならグレー表示にする。 */
  hasOpenSlot: boolean;
  /** セル内に表示する短い文字列（例: "昼 2/3"）。 */
  lines: string[];
};

/** 枠の情報が無い（取得前・範囲外）ときに、枠のボタンに出す文言。 */
const NO_SLOT_INFO_LABEL = "枠の情報がありません";

// 枠の一覧を、枠のキーで引けるようにする関数。
// slots: Slot[] サーバーが返した枠の一覧。
// 戻り値: Map<string, Slot> 枠のキー → 枠。
export function indexSlotsByKey(slots: Slot[]): Map<string, Slot> {
  return new Map(slots.map((slot) => [slot.slot_key, slot]));
}

// 枠が提出できる状態か判定する関数（サーバーの判定結果を読むだけ）。
// slot: Slot 枠。
// 戻り値: boolean 押せない理由が無ければ true。
export function isOpenSlot(slot: Slot): boolean {
  return slot.blocked_reason === null;
}

// 枠が営業日のものか判定する関数。日曜と営業しない日は false。
// なぜ必要: 管理画面の人数調整では、営業日の枠だけを表示するため。
// slot: Slot 枠。
// 戻り値: boolean 営業日なら true。
export function isBusinessDaySlot(slot: Slot): boolean {
  return slot.blocked_reason !== "sunday" && slot.blocked_reason !== "closed_day";
}

// カレンダーのセルに「確定/上限」を出す枠か判定する関数。受付期間内の枠（押せる・満員）だけ出す。
// slot: Slot 枠。
// 戻り値: boolean 表示するなら true。
function shouldShowCount(slot: Slot): boolean {
  return isOpenSlot(slot) || slot.blocked_reason === "full";
}

// 枠の「確定/上限」を、カレンダーのセル用の短い文字列にする関数。
// slot: Slot 枠。
// 戻り値: string "昼 1/3" のような文字列。
function formatCountLine(slot: Slot): string {
  return `${SLOT_KIND_SHORT_LABELS[slot.kind]} ${slot.confirmed_count}/${slot.capacity}`;
}

// 月カレンダーの1日分のセルに出す情報を作る関数。枠の情報が無い日付は、押せない扱いにする。
// dateKey: string "YYYY-MM-DD"。
// slotByKey: Map<string, Slot> 枠のキー → 枠。
// 戻り値: CalendarCellInfo 押せる枠があるかと、表示する行。
export function buildCalendarCellInfo(dateKey: string, slotByKey: Map<string, Slot>): CalendarCellInfo {
  // ブロック: その日のランチ・ディナーのうち、情報がある枠だけを集める
  const daySlots = SLOT_KINDS_IN_ORDER.map((slotKind) => slotByKey.get(buildSlotKey(dateKey, slotKind))).filter(
    (slot): slot is Slot => slot !== undefined,
  );

  // ブロック: 押せる枠があるかと、受付期間内の枠の人数を表示用にまとめる
  return {
    hasOpenSlot: daySlots.some(isOpenSlot),
    lines: daySlots.filter(shouldShowCount).map(formatCountLine),
  };
}

// 枠のボタンに、名前の後ろに出す状態の文言を作る関数。
// slot: Slot | undefined 枠。情報が無ければ undefined。
// 戻り値: string 空き状況、または押せない理由。
export function describeSlotState(slot: Slot | undefined): string {
  if (slot === undefined) return NO_SLOT_INFO_LABEL;
  if (slot.blocked_reason !== null) return BLOCK_REASON_LABELS[slot.blocked_reason];
  return `空きあり（${slot.confirmed_count}/${slot.capacity}人）`;
}

// 画面表示用の文字列を作る関数。複数の画面で同じ表記にそろえるため、ここにまとめる。

import { getWeekdayLabel, parseDateKey } from "./dates";
import { SLOT_KIND_LABELS, splitSlotKey } from "./rules";

// 日付キーを、画面表示用の文字列にする関数。
// dateKey: string "YYYY-MM-DD"。
// 戻り値: string "12/1(火)" のような文字列。
export function formatDateLabel(dateKey: string): string {
  const date = parseDateKey(dateKey);
  return `${date.getMonth() + 1}/${date.getDate()}(${getWeekdayLabel(date)})`;
}

// 枠のキーを、画面表示用の文字列にする関数。
// slotKey: string 枠のキー。
// 戻り値: string "12/1(火) ディナー" のような文字列。
export function formatSlotLabel(slotKey: string): string {
  const { dateKey, slotKind } = splitSlotKey(slotKey);
  return `${formatDateLabel(dateKey)} ${SLOT_KIND_LABELS[slotKind]}`;
}

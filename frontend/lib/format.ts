// 画面表示用の文字列を作る関数。複数の画面で同じ表記にそろえるため、ここにまとめる。

import { getWeekdayLabel, padTwoDigits, parseDateKey } from "./dates";
import { SLOT_KIND_LABELS, splitSlotKey } from "./rules";

// 日付を、月と日だけの表示用の文字列にする関数。
// date: Date 対象の日付。
// 戻り値: string "12/1" のような文字列。
export function formatMonthDay(date: Date): string {
  return `${date.getMonth() + 1}/${date.getDate()}`;
}

// 日付を、曜日つきの表示用の文字列にする関数。
// date: Date 対象の日付。
// 戻り値: string "12/1(火)" のような文字列。
export function formatDateWithWeekday(date: Date): string {
  return `${formatMonthDay(date)}(${getWeekdayLabel(date)})`;
}

// 日付キーを、画面表示用の文字列にする関数。
// dateKey: string "YYYY-MM-DD"。
// 戻り値: string "12/1(火)" のような文字列。
export function formatDateLabel(dateKey: string): string {
  return formatDateWithWeekday(parseDateKey(dateKey));
}

// 日時を、月日と時刻の表示用の文字列にする関数。提出期限の表示に使う。
// date: Date 対象の日時。
// 戻り値: string "12/1 15:00" のような文字列。
export function formatDateTimeLabel(date: Date): string {
  return `${formatMonthDay(date)} ${padTwoDigits(date.getHours())}:${padTwoDigits(date.getMinutes())}`;
}

// 枠のキーを、画面表示用の文字列にする関数。
// slotKey: string 枠のキー。
// 戻り値: string "12/1(火) ディナー" のような文字列。
export function formatSlotLabel(slotKey: string): string {
  const { dateKey, slotKind } = splitSlotKey(slotKey);
  return `${formatDateLabel(dateKey)} ${SLOT_KIND_LABELS[slotKind]}`;
}

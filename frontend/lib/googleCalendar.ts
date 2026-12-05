// Googleカレンダーに予定を追加するリンクを作る関数。
// なぜURL方式: ログイン済みのGoogleアカウントの画面で本人が確認して追加でき、こちらにカレンダーの権限が要らないため。

import { formatSlotLabel } from "./format";
import { splitSlotKey } from "./rules";
import type { Shift } from "./types";

/** Googleカレンダーの予定作成画面のURL。 */
const GOOGLE_CALENDAR_RENDER_URL = "https://calendar.google.com/calendar/render";
/** Googleカレンダーに渡すタイムゾーン。店の時刻は日本時間で決まっているため。 */
const SHOP_TIME_ZONE = "Asia/Tokyo";

// 日付キーと "HH:MM" を、Googleカレンダーの日時の形式にする関数。
// dateKey: string "YYYY-MM-DD"。
// time: string "HH:MM"。
// 戻り値: string "YYYYMMDDTHHMM00" の形の文字列（タイムゾーンは別に渡す）。
export function formatCalendarDateTime(dateKey: string, time: string): string {
  return `${dateKey.replaceAll("-", "")}T${time.replace(":", "")}00`;
}

// Googleカレンダーに予定を追加するURLを作る関数。
// shift: Shift 追加するシフト。
// 戻り値: string Googleカレンダーの予定作成画面のURL。
export function buildGoogleCalendarUrl(shift: Shift): string {
  // ブロック: 開始・終了の日時を、Googleカレンダーの形式にする
  const { dateKey } = splitSlotKey(shift.slot_key);
  const startDateTime = formatCalendarDateTime(dateKey, shift.start_time);
  const endDateTime = formatCalendarDateTime(dateKey, shift.end_time);

  // ブロック: クエリを組み立てる
  const params = new URLSearchParams({
    action: "TEMPLATE",
    text: `バイト（${formatSlotLabel(shift.slot_key)}）`,
    dates: `${startDateTime}/${endDateTime}`,
    ctz: SHOP_TIME_ZONE,
    details: shift.note,
  });
  return `${GOOGLE_CALENDAR_RENDER_URL}?${params.toString()}`;
}

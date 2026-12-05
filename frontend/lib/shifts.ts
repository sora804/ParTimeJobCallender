// シフトの一覧を扱う共通関数。

import type { Shift } from "./types";

// シフトを枠のキーの順（日付順）に並べる関数。元の一覧は書き換えない。
// なぜ枠のキーで並べる: 枠のキーは "YYYY-MM-DD-lunch" の形で、辞書順が日付順になるため。
// 同じ日の中は辞書順で dinner → lunch になる。表示の見やすさだけの話で、正しさには影響しない。
// shifts: Shift[] 並べるシフト。
// 戻り値: Shift[] 並べた新しい一覧。
export function sortShiftsBySlot(shifts: Shift[]): Shift[] {
  return [...shifts].sort((left, right) => left.slot_key.localeCompare(right.slot_key));
}

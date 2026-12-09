"use client";

// 自分のシフトを、Googleカレンダーへ手動で追加するリンクの一覧。
// なぜ手動のリンク: 自動追加が失敗したときの手段として用意するため（docs-JA/frontend）。

import { formatSlotLabel } from "@/lib/format";
import { buildGoogleCalendarUrl } from "@/lib/googleCalendar";
import type { Shift } from "@/lib/types";

// Googleカレンダーへの追加リンクの一覧を表示するコンポーネント。
// props: { shifts: Shift[] } 自分の確定済みシフト（表示する順に並べておく）。
// 戻り値: JSX シフトごとの内容とリンク。無ければその旨。
export function CalendarLinkList({ shifts }: { shifts: Shift[] }) {
  return (
    <>
      {shifts.length === 0 && <p className="muted">確定済みのシフトはありません。</p>}
      {shifts.map((shift) => (
        <div key={shift.id} className="row-between card">
          <span>
            {formatSlotLabel(shift.slot_key)} {shift.start_time}〜{shift.end_time}
          </span>
          <a className="button-link" href={buildGoogleCalendarUrl(shift)} target="_blank" rel="noopener noreferrer">
            Googleカレンダーに追加
          </a>
        </div>
      ))}
    </>
  );
}

"use client";

// シフト表の、1日分の名簿（ランチ・ディナー）。

import { parseDateKey } from "@/lib/dates";
import { formatDateWithWeekday } from "@/lib/format";
import { SLOT_KIND_LABELS, SLOT_KINDS_IN_ORDER } from "@/lib/rules";
import type { ScheduleDay } from "@/lib/types";

// 1日分の名簿を表示するコンポーネント。
// props: { scheduleDay: ScheduleDay } その日の名簿。
// 戻り値: JSX 日付と、枠ごとの名前・時間の表。
export function DayRosterCard({ scheduleDay }: { scheduleDay: ScheduleDay }) {
  return (
    <div className="card">
      <strong>{formatDateWithWeekday(parseDateKey(scheduleDay.date))}</strong>
      <table className="spaced-top-s">
        <tbody>
          {SLOT_KINDS_IN_ORDER.map((slotKind) => (
            <tr key={slotKind}>
              <th className="schedule-kind-header">{SLOT_KIND_LABELS[slotKind]}</th>
              <td>
                {scheduleDay[slotKind].length === 0 && <span className="muted">なし</span>}
                {scheduleDay[slotKind].map((member) => (
                  <div key={member.id}>
                    {member.user_name}　{member.start_time}〜{member.end_time}
                  </div>
                ))}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

"use client";

// シフト表画面。週カレンダー（月曜〜土曜）で名簿と時間を表示する。
// 週の名簿はサーバー(GET /schedule)から取得する。自分のシフトには「Googleカレンダーに追加」リンクを出す。
// 自動追加が失敗したときの手動用（docs-JA/frontend）。

import { useState } from "react";
import { api } from "@/lib/api";
import { addDays, DAYS_PER_WEEK, formatDateKey, parseDateKey } from "@/lib/dates";
import { formatDateWithWeekday, formatMonthDay, formatSlotLabel } from "@/lib/format";
import { buildGoogleCalendarUrl } from "@/lib/googleCalendar";
import { SLOT_KIND_LABELS, SLOT_KINDS_IN_ORDER } from "@/lib/rules";
import { sortShiftsBySlot } from "@/lib/shifts";
import type { ScheduleDay } from "@/lib/types";
import { useFetch } from "@/lib/useFetch";

// 週の見出しの文字列を作る関数。
// scheduleDays: ScheduleDay[] | null 週の名簿。取得前は null。
// 戻り値: string "11/23 〜 11/28" のような文字列。取得前は読み込み中の表示。
function formatWeekRangeLabel(scheduleDays: ScheduleDay[] | null): string {
  if (!scheduleDays || scheduleDays.length === 0) return "読み込み中…";
  const firstDay = parseDateKey(scheduleDays[0].date);
  const lastDay = parseDateKey(scheduleDays[scheduleDays.length - 1].date);
  return `${formatMonthDay(firstDay)} 〜 ${formatMonthDay(lastDay)}`;
}

// シフト表画面を表示するコンポーネント。
// 戻り値: JSX 週の切り替え、日ごとの名簿、自分のシフトのGoogleカレンダー追加リンク。
export default function SchedulePage() {
  const [anyDateInWeek, setAnyDateInWeek] = useState<Date>(() => new Date());
  const weekKey = formatDateKey(anyDateInWeek);

  // ブロック: 表示する週の名簿を取得する（週が変わると取得し直し、古い週の応答は捨てる）
  const { data: scheduleDays, error: scheduleError } = useFetch(weekKey, () => api.getSchedule(weekKey));

  // ブロック: 自分のシフト（Googleカレンダーへの追加用）は、週に関係なく全件を一度だけ取得する
  const { data: myShiftsData, error: myShiftsError } = useFetch("my-shifts", () => api.listMyShifts());
  const myShifts = sortShiftsBySlot(myShiftsData ?? []);
  const errorMessage = scheduleError ?? myShiftsError;

  return (
    <>
      <h1>シフト表</h1>
      {errorMessage && <div className="message message-error">{errorMessage}</div>}

      {/* ブロック: 週の切り替え */}
      <div className="row-between spaced-bottom-m">
        <button
          type="button"
          className="button-secondary"
          onClick={() => setAnyDateInWeek(addDays(anyDateInWeek, -DAYS_PER_WEEK))}
        >
          前の週
        </button>
        <strong>{formatWeekRangeLabel(scheduleDays)}</strong>
        <button
          type="button"
          className="button-secondary"
          onClick={() => setAnyDateInWeek(addDays(anyDateInWeek, DAYS_PER_WEEK))}
        >
          次の週
        </button>
      </div>

      {/* ブロック: 日ごとの名簿（日曜は休みのため、サーバーも返さない） */}
      {scheduleDays?.map((scheduleDay) => (
        <div key={scheduleDay.date} className="card">
          <strong>{formatDateWithWeekday(parseDateKey(scheduleDay.date))}</strong>
          <table className="spaced-top-s">
            <tbody>
              {SLOT_KINDS_IN_ORDER.map((slotKind) => {
                const members = scheduleDay[slotKind];
                return (
                  <tr key={slotKind}>
                    <th className="schedule-kind-header">{SLOT_KIND_LABELS[slotKind]}</th>
                    <td>
                      {members.length === 0 && <span className="muted">なし</span>}
                      {members.map((member) => (
                        <div key={member.id}>
                          {member.user_name}　{member.start_time}〜{member.end_time}
                        </div>
                      ))}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ))}

      {/* ブロック: 自分のシフトをGoogleカレンダーへ手動追加する */}
      <h2>自分のシフトをGoogleカレンダーに追加</h2>
      {myShifts.length === 0 && <p className="muted">確定済みのシフトはありません。</p>}
      {myShifts.map((shift) => (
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

"use client";

// シフト表画面。週カレンダー（月曜〜土曜）で名簿と時間を表示する。
// 週の名簿はサーバー(GET /schedule)から取得する。自分のシフトには「Googleカレンダーに追加」リンクを出す。
// 自動追加が失敗したときの手動用（docs-JA/frontend）。

import { useState } from "react";
import { CalendarLinkList } from "@/components/schedule/CalendarLinkList";
import { DayRosterCard } from "@/components/schedule/DayRosterCard";
import { api } from "@/lib/api";
import { addDays, DAYS_PER_WEEK, formatDateKey, parseDateKey } from "@/lib/dates";
import { formatMonthDay } from "@/lib/format";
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
        <DayRosterCard key={scheduleDay.date} scheduleDay={scheduleDay} />
      ))}

      {/* ブロック: 自分のシフトをGoogleカレンダーへ手動追加する */}
      <h2>自分のシフトをGoogleカレンダーに追加</h2>
      <CalendarLinkList shifts={myShifts} />
    </>
  );
}

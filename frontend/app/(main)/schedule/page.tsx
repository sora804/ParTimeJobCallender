"use client";

// シフト表画面。週カレンダー（月曜〜土曜）で名簿と時間を表示する。
// 週の名簿はサーバー(GET /schedule)から取得する。自分のシフトには「Googleカレンダーに追加」リンクを出す。
// 自動追加が失敗したときの手動用（docs/frontend）。

import { useState } from "react";
import { api } from "@/lib/api";
import { addDays, formatDateKey, getWeekdayLabel, parseDateKey } from "@/lib/dates";
import { formatSlotLabel } from "@/lib/format";
import { useFetch } from "@/lib/useFetch";
import { SLOT_KIND_LABELS, splitSlotKey } from "@/lib/rules";
import type { Shift, SlotKind } from "@/lib/types";

const SLOT_KINDS: SlotKind[] = ["lunch", "dinner"];

// Googleカレンダーに予定を追加するURLを作る関数。
// なぜURL方式: ログイン済みのGoogleアカウントの画面で本人が確認して追加でき、こちらにカレンダーの権限が要らないため。
// shift: Shift 追加するシフト。
// 戻り値: string Googleカレンダーの予定作成画面のURL。
function buildGoogleCalendarUrl(shift: Shift): string {
  // ブロック: 日時を "YYYYMMDDTHHMM00" 形式にする（時刻はローカル時刻として渡す）
  const { dateKey } = splitSlotKey(shift.slot_key);
  const compactDate = dateKey.replaceAll("-", "");
  const toCompact = (time: string) => `${compactDate}T${time.replace(":", "")}00`;

  // ブロック: クエリを組み立てる
  const params = new URLSearchParams({
    action: "TEMPLATE",
    text: `バイト（${formatSlotLabel(shift.slot_key)}）`,
    dates: `${toCompact(shift.start_time)}/${toCompact(shift.end_time)}`,
    ctz: "Asia/Tokyo",
    details: shift.note,
  });
  return `https://calendar.google.com/calendar/render?${params.toString()}`;
}

export default function SchedulePage() {
  const [weekBase, setWeekBase] = useState<Date>(() => new Date());

  const weekKey = formatDateKey(weekBase);

  // ブロック: 表示する週の名簿を取得する（週が変わると取得し直し、古い週の応答は捨てる）
  const { data: days, error: scheduleError } = useFetch(weekKey, () => api.getSchedule(weekKey));

  // ブロック: 自分のシフト（Googleカレンダーへの追加用）は、週に関係なく全件を一度だけ取得する
  const { data: myShiftsData, error: myShiftsError } = useFetch("my-shifts", () => api.listMyShifts());
  const myShifts = [...(myShiftsData ?? [])].sort((a: Shift, b: Shift) => a.slot_key.localeCompare(b.slot_key));
  const errorMessage = scheduleError ?? myShiftsError;

  // 週の見出し（"11/23 〜 11/28"）。取得前は、表示しようとしている週の月曜〜土曜から計算する。
  const firstDay = days ? parseDateKey(days[0].date) : null;
  const lastDay = days ? parseDateKey(days[days.length - 1].date) : null;

  return (
    <>
      <h1>シフト表</h1>
      {errorMessage && <div className="message message-error">{errorMessage}</div>}

      {/* ブロック: 週の切り替え */}
      <div className="row-between" style={{ marginBottom: 8 }}>
        <button type="button" className="button-secondary" onClick={() => setWeekBase(addDays(weekBase, -7))}>
          前の週
        </button>
        <strong>
          {firstDay && lastDay
            ? `${firstDay.getMonth() + 1}/${firstDay.getDate()} 〜 ${lastDay.getMonth() + 1}/${lastDay.getDate()}`
            : "読み込み中…"}
        </strong>
        <button type="button" className="button-secondary" onClick={() => setWeekBase(addDays(weekBase, 7))}>
          次の週
        </button>
      </div>

      {/* ブロック: 日ごとの名簿（日曜は休みのため、サーバーも返さない） */}
      {days?.map((day) => {
        const date = parseDateKey(day.date);
        return (
          <div key={day.date} className="card">
            <strong>
              {date.getMonth() + 1}/{date.getDate()}({getWeekdayLabel(date)})
            </strong>
            <table style={{ marginTop: 6 }}>
              <tbody>
                {SLOT_KINDS.map((slotKind) => {
                  const members = day[slotKind];
                  return (
                    <tr key={slotKind}>
                      <th style={{ width: "5.5em" }}>{SLOT_KIND_LABELS[slotKind]}</th>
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
        );
      })}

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

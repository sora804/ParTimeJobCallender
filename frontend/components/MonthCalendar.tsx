"use client";

// 月カレンダー（提出画面で使う）。
// なぜ自作: カレンダー表示のライブラリは未決定のため。必要なのは「日付を押す」「押せない日をグレーにする」だけで、自作で足りる。

import { formatDateKey, getMonthGridDates, WEEKDAY_LABELS } from "@/lib/dates";
import type { CalendarCellInfo } from "@/lib/slotDisplay";

/** 「前の月」ボタンで、表示する月をずらす量。 */
const PREVIOUS_MONTH_OFFSET = -1;
/** 「次の月」ボタンで、表示する月をずらす量。 */
const NEXT_MONTH_OFFSET = 1;

type MonthCalendarProps = {
  /** 表示する月の任意の日。 */
  monthDate: Date;
  /** 選択中の日付キー。未選択なら null。 */
  selectedDateKey: string | null;
  /** 日付キーから、セルの表示情報を返す関数。 */
  getCellInfo: (dateKey: string) => CalendarCellInfo;
  /** 日付を押したときの処理。 */
  onSelectDate: (dateKey: string) => void;
  /** 前の月・次の月ボタンの処理。前の月は -1、次の月は 1 を渡す。 */
  onChangeMonth: (monthOffset: number) => void;
};

// 日付のセルに付けるクラス名を作る関数。
// cellInfo: CalendarCellInfo セルの表示情報。
// state: { isOutsideMonth: boolean; isSelected: boolean } 表示中の月の外か、選択中か。
// 戻り値: string 空白区切りのクラス名。
function buildCellClassName(cellInfo: CalendarCellInfo, state: { isOutsideMonth: boolean; isSelected: boolean }): string {
  return [
    "calendar-cell",
    cellInfo.hasOpenSlot ? "is-open" : "is-disabled",
    state.isOutsideMonth ? "is-outside" : "",
    state.isSelected ? "is-selected" : "",
  ].join(" ");
}

// 月カレンダーを表示するコンポーネント。
// props: MonthCalendarProps 表示する月、選択状態、セル情報の取得関数、各操作。
// 戻り値: JSX 月カレンダー。
export function MonthCalendar({
  monthDate,
  selectedDateKey,
  getCellInfo,
  onSelectDate,
  onChangeMonth,
}: MonthCalendarProps) {
  const gridDates = getMonthGridDates(monthDate);

  return (
    <div className="calendar">
      {/* ブロック: 月の切り替え */}
      <div className="calendar-header">
        <button type="button" className="button-secondary" onClick={() => onChangeMonth(PREVIOUS_MONTH_OFFSET)}>
          前の月
        </button>
        <strong>
          {monthDate.getFullYear()}年{monthDate.getMonth() + 1}月
        </strong>
        <button type="button" className="button-secondary" onClick={() => onChangeMonth(NEXT_MONTH_OFFSET)}>
          次の月
        </button>
      </div>

      {/* ブロック: 曜日の見出しと日付のセル */}
      <div className="calendar-grid">
        {WEEKDAY_LABELS.map((label) => (
          <div key={label} className="calendar-weekday">
            {label}
          </div>
        ))}
        {gridDates.map((date) => {
          const dateKey = formatDateKey(date);
          const cellInfo = getCellInfo(dateKey);
          const className = buildCellClassName(cellInfo, {
            isOutsideMonth: date.getMonth() !== monthDate.getMonth(),
            isSelected: dateKey === selectedDateKey,
          });

          return (
            <button
              key={dateKey}
              type="button"
              className={className}
              // 押せない日でも、理由を見せるために選択自体はできるようにする（提出は不可）
              onClick={() => onSelectDate(dateKey)}
            >
              <span className="calendar-day">{date.getDate()}</span>
              {cellInfo.lines.map((line) => (
                <span key={line} className="calendar-line">
                  {line}
                </span>
              ))}
            </button>
          );
        })}
      </div>
    </div>
  );
}

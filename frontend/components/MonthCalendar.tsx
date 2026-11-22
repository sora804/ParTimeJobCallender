"use client";

// 月カレンダー（提出画面で使う）。
// なぜ自作: カレンダー表示のライブラリは未決定のため。必要なのは「日付を押す」「押せない日をグレーにする」だけで、自作で足りる。

import { formatDateKey, getMonthGridDates } from "@/lib/dates";

const WEEKDAY_HEADERS = ["日", "月", "火", "水", "木", "金", "土"];

/** 1日分のセルに表示する情報。 */
export type CalendarCellInfo = {
  /** 押せる枠が1つでもあれば true。false ならグレー表示にする。 */
  hasOpenSlot: boolean;
  /** セル内に表示する短い文字列（例: "昼 2/3"）。 */
  lines: string[];
};

type MonthCalendarProps = {
  /** 表示する月の任意の日。 */
  monthDate: Date;
  /** 選択中の日付キー。未選択なら null。 */
  selectedDateKey: string | null;
  /** 日付キーから、セルの表示情報を返す関数。 */
  getCellInfo: (dateKey: string) => CalendarCellInfo;
  /** 日付を押したときの処理。 */
  onSelectDate: (dateKey: string) => void;
  /** 前の月・次の月ボタンの処理。 */
  onChangeMonth: (monthOffset: number) => void;
};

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
        <button type="button" className="button-secondary" onClick={() => onChangeMonth(-1)}>
          前の月
        </button>
        <strong>
          {monthDate.getFullYear()}年{monthDate.getMonth() + 1}月
        </strong>
        <button type="button" className="button-secondary" onClick={() => onChangeMonth(1)}>
          次の月
        </button>
      </div>

      {/* ブロック: 曜日の見出しと日付のセル */}
      <div className="calendar-grid">
        {WEEKDAY_HEADERS.map((label) => (
          <div key={label} className="calendar-weekday">
            {label}
          </div>
        ))}
        {gridDates.map((date) => {
          const dateKey = formatDateKey(date);
          const info = getCellInfo(dateKey);
          const isOutsideMonth = date.getMonth() !== monthDate.getMonth();
          const classNames = [
            "calendar-cell",
            info.hasOpenSlot ? "is-open" : "is-disabled",
            isOutsideMonth ? "is-outside" : "",
            dateKey === selectedDateKey ? "is-selected" : "",
          ].join(" ");

          return (
            <button
              key={dateKey}
              type="button"
              className={classNames}
              // 押せない日でも、理由を見せるために選択自体はできるようにする（提出は不可）
              onClick={() => onSelectDate(dateKey)}
            >
              <span className="calendar-day">{date.getDate()}</span>
              {info.lines.map((line) => (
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

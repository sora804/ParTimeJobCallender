"use client";

// 管理画面の、設定済みの営業しない日の一覧と「削除」ボタン。

import { formatDateLabel } from "@/lib/format";
import type { ClosedDay } from "@/lib/types";

type ClosedDayListProps = {
  /** 表示する日。 */
  closedDays: ClosedDay[];
  /** 「削除」を押したときの処理。削除する日付 "YYYY-MM-DD" を渡す。 */
  onRemove: (date: string) => void;
};

// 営業しない日の一覧を表示するコンポーネント。
// props: ClosedDayListProps 日の一覧、削除の処理。
// 戻り値: JSX 日ごとの日付・理由と削除ボタン。
export function ClosedDayList({ closedDays, onRemove }: ClosedDayListProps) {
  return (
    <>
      {closedDays.map((closedDay) => (
        <div key={closedDay.date} className="row-between card">
          <span>
            {formatDateLabel(closedDay.date)}　{closedDay.reason}
          </span>
          <button type="button" className="button-danger" onClick={() => onRemove(closedDay.date)}>
            削除
          </button>
        </div>
      ))}
    </>
  );
}

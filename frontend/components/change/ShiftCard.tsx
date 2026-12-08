"use client";

// 変更画面の、シフト1件分のカード。内容と提出期限を表示し、操作は子として受け取る。

import type { ReactNode } from "react";
import { formatDateTimeLabel, formatSlotLabel } from "@/lib/format";
import { getSubmissionDeadline } from "@/lib/rules";
import type { Shift } from "@/lib/types";

type ShiftCardProps = {
  /** 表示するシフト。 */
  shift: Shift;
  /** 提出期限を過ぎているか。 */
  isLocked: boolean;
  /** 内容の下に置く操作。 */
  children: ReactNode;
};

// シフト1件分のカードを表示するコンポーネント。
// props: ShiftCardProps シフト、期限後か、操作。
// 戻り値: JSX 枠の名前・期限・時間・備考と、操作。
export function ShiftCard({ shift, isLocked, children }: ShiftCardProps) {
  return (
    <div className="card">
      {/* ブロック: シフトの内容と提出期限 */}
      <div className="row-between">
        <strong>{formatSlotLabel(shift.slot_key)}</strong>
        <span className="badge">
          {isLocked ? "期限後" : `期限 ${formatDateTimeLabel(getSubmissionDeadline(shift.slot_key))}`}
        </span>
      </div>
      <div>
        {shift.start_time}〜{shift.end_time}
        {shift.note && <span className="muted">　備考: {shift.note}</span>}
      </div>
      {children}
    </div>
  );
}

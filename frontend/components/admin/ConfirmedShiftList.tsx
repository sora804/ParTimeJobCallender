"use client";

// 管理画面の、確定済みシフトの一覧と「取消」ボタン。

import { formatSlotLabel } from "@/lib/format";
import type { Shift } from "@/lib/types";

type ConfirmedShiftListProps = {
  /** 表示するシフト。 */
  shifts: Shift[];
  /** 「取消」を押したときの処理。 */
  onCancel: (shift: Shift) => void;
};

// 確定済みシフトの一覧を表示するコンポーネント。
// props: ConfirmedShiftListProps シフトの一覧、取消の処理。
// 戻り値: JSX シフトごとの内容と取消ボタン。
export function ConfirmedShiftList({ shifts, onCancel }: ConfirmedShiftListProps) {
  return (
    <>
      {shifts.map((shift) => (
        <div key={shift.id} className="row-between card">
          <span>
            {formatSlotLabel(shift.slot_key)}　{shift.user_name}　{shift.start_time}〜{shift.end_time}
          </span>
          <button type="button" className="button-danger" onClick={() => onCancel(shift)}>
            取消
          </button>
        </div>
      ))}
    </>
  );
}

"use client";

// 管理画面の、営業しない日の追加フォーム。入力だけを持ち、送信は呼び出し側が行う。

import { useState } from "react";
import type { ClosedDay } from "@/lib/types";

type ClosedDayAddFormProps = {
  /** 操作中で、押せないか。 */
  isBusy: boolean;
  /** 「追加する」を押したときの処理。成功したら true を返すと、入力欄を空にする。 */
  onAdd: (closedDay: ClosedDay) => Promise<boolean>;
};

// 営業しない日の追加フォームを表示するコンポーネント。
// props: ClosedDayAddFormProps 操作中か、追加の処理。
// 戻り値: JSX 日付と理由の入力欄と、追加ボタン。
export function ClosedDayAddForm({ isBusy, onAdd }: ClosedDayAddFormProps) {
  // ブロック: 入力状態
  const [date, setDate] = useState("");
  const [reason, setReason] = useState("");

  // 追加を実行する関数。成功したら入力欄を空にする。
  const submitClosedDay = async (): Promise<void> => {
    if (!(await onAdd({ date, reason }))) return;
    setDate("");
    setReason("");
  };

  return (
    <div className="card">
      <label htmlFor="closed-date">日付</label>
      <input id="closed-date" type="date" value={date} onChange={(event) => setDate(event.target.value)} />
      <label htmlFor="closed-reason">理由（祝日、臨時休業など）</label>
      <input id="closed-reason" value={reason} onChange={(event) => setReason(event.target.value)} />
      <p>
        <button type="button" disabled={isBusy} onClick={() => void submitClosedDay()}>
          追加する
        </button>
      </p>
    </div>
  );
}

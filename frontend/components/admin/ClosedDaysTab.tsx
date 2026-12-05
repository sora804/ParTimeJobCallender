"use client";

// 管理画面の、営業しない日の設定タブ。日曜は固定で休みのため、設定は不要。

import { useState } from "react";
import { api } from "@/lib/api";
import { formatDateLabel } from "@/lib/format";
import { useApiAction, type ReportError } from "@/lib/useApiAction";
import { useFetch } from "@/lib/useFetch";

// 営業しない日の設定タブを表示するコンポーネント。
// props: { onError: ReportError } 失敗を親に伝える関数。
// 戻り値: JSX 追加フォームと、設定済みの日の一覧。
export function ClosedDaysTab({ onError }: { onError: ReportError }) {
  // ブロック: 営業しない日の一覧を取得する（追加・削除のあとは取得し直す）
  const { data: closedDays, error: loadError, reload } = useFetch("admin-closed-days", () => api.listClosedDays());
  const { isBusy, runAction } = useApiAction(onError);

  // ブロック: 追加フォームの入力状態
  const [date, setDate] = useState("");
  const [reason, setReason] = useState("");

  // 追加を実行する関数。成功したら入力欄を空にする。
  const addClosedDay = async (): Promise<void> => {
    await runAction(async () => {
      await api.addClosedDay({ date, reason });
      setDate("");
      setReason("");
      reload();
    });
  };

  // 削除を実行する関数。
  // targetDate: string 削除する日付 "YYYY-MM-DD"。
  const removeClosedDay = async (targetDate: string): Promise<void> => {
    await runAction(async () => {
      await api.removeClosedDay(targetDate);
      reload();
    });
  };

  return (
    <>
      {/* ブロック: 追加フォーム */}
      <p className="muted">日曜は常に休みのため、設定不要です。</p>
      <div className="card">
        <label htmlFor="closed-date">日付</label>
        <input id="closed-date" type="date" value={date} onChange={(event) => setDate(event.target.value)} />
        <label htmlFor="closed-reason">理由（祝日、臨時休業など）</label>
        <input id="closed-reason" value={reason} onChange={(event) => setReason(event.target.value)} />
        <p>
          <button type="button" disabled={isBusy} onClick={() => void addClosedDay()}>
            追加する
          </button>
        </p>
      </div>

      {/* ブロック: 設定済みの日の一覧と削除ボタン */}
      {loadError && <div className="message message-error">{loadError}</div>}
      {closedDays === null && !loadError && <p>読み込み中…</p>}
      {closedDays?.map((closedDay) => (
        <div key={closedDay.date} className="row-between card">
          <span>
            {formatDateLabel(closedDay.date)}　{closedDay.reason}
          </span>
          <button type="button" className="button-danger" onClick={() => void removeClosedDay(closedDay.date)}>
            削除
          </button>
        </div>
      ))}
    </>
  );
}

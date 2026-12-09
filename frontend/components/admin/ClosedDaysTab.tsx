"use client";

// 管理画面の、営業しない日の設定タブ。日曜は固定で休みのため、設定は不要。
// 追加フォームと一覧は別の部品に分ける（1ファイル1目的にするため）。ここは取得と送信だけを行う。

import { ClosedDayAddForm } from "@/components/admin/ClosedDayAddForm";
import { ClosedDayList } from "@/components/admin/ClosedDayList";
import { api } from "@/lib/api";
import type { ClosedDay } from "@/lib/types";
import { useApiAction, type ReportError } from "@/lib/useApiAction";
import { useFetch } from "@/lib/useFetch";

// 営業しない日の設定タブを表示するコンポーネント。
// props: { onError: ReportError } 失敗を親に伝える関数。
// 戻り値: JSX 追加フォームと、設定済みの日の一覧。
export function ClosedDaysTab({ onError }: { onError: ReportError }) {
  // ブロック: 営業しない日の一覧を取得する（追加・削除のあとは取得し直す）
  const { data: closedDays, error: loadError, reload } = useFetch("admin-closed-days", () => api.listClosedDays());
  const { isBusy, runAction } = useApiAction(onError);

  // 追加を実行する関数。
  // closedDay: ClosedDay 追加する日と理由。
  // 戻り値: Promise<boolean> 成功なら true。
  const addClosedDay = (closedDay: ClosedDay): Promise<boolean> =>
    runAction(async () => {
      await api.addClosedDay(closedDay);
      reload();
    });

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
      <ClosedDayAddForm isBusy={isBusy} onAdd={addClosedDay} />

      {/* ブロック: 設定済みの日の一覧 */}
      {loadError && <div className="message message-error">{loadError}</div>}
      {closedDays === null && !loadError && <p>読み込み中…</p>}
      <ClosedDayList closedDays={closedDays ?? []} onRemove={(date) => void removeClosedDay(date)} />
    </>
  );
}

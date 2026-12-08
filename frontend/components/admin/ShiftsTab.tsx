"use client";

// 管理画面の、シフトの取消・手動追加タブ。手動追加は提出期限後でもできる（満員・営業しない日・日曜はサーバーが拒否する）。

import { ConfirmedShiftList } from "@/components/admin/ConfirmedShiftList";
import { ManualShiftForm, type ManualShiftTarget } from "@/components/admin/ManualShiftForm";
import { api } from "@/lib/api";
import { buildSlotKey, DEFAULT_TIMES } from "@/lib/rules";
import type { Shift } from "@/lib/types";
import { useApiAction, type ReportError } from "@/lib/useApiAction";
import { useFetch } from "@/lib/useFetch";

/** 手動追加したシフトに付ける備考。後から見て、本人の提出ではないと分かるようにする。 */
const MANUAL_ADD_NOTE = "手動追加";

// シフトの取消・手動追加タブを表示するコンポーネント。
// props: { onError: ReportError } 失敗を親に伝える関数。
// 戻り値: JSX 手動追加フォームと、確定済みシフトの一覧。
export function ShiftsTab({ onError }: { onError: ReportError }) {
  // ブロック: シフトと利用者の一覧を取得する（追加・取消のあとは取得し直す）
  const { data: shiftsAndUsers, error: loadError, reload } = useFetch("admin-shifts", () =>
    Promise.all([api.listAllShifts(), api.listUsers()]),
  );
  const [shifts, users] = shiftsAndUsers ?? [null, []];
  const { isBusy, runAction } = useApiAction(onError);

  // 手動追加を実行する関数。時間はその枠の標準の時間にする。
  // target: ManualShiftTarget 追加する利用者・日付・枠。
  const addShiftManually = async ({ userEmail, dateKey, slotKind }: ManualShiftTarget): Promise<void> => {
    await runAction(async () => {
      await api.addShiftAsAdmin(userEmail, {
        slot_key: buildSlotKey(dateKey, slotKind),
        start_time: DEFAULT_TIMES[slotKind].start,
        end_time: DEFAULT_TIMES[slotKind].end,
        note: MANUAL_ADD_NOTE,
      });
      reload();
    });
  };

  // 取消を確認してから実行する関数。確認でやめたら何もしない。
  // shift: Shift 取り消すシフト。
  const confirmAndCancel = async (shift: Shift): Promise<void> => {
    if (!window.confirm(`${shift.user_name}さんのシフトを取り消します。よろしいですか？`)) return;
    await runAction(async () => {
      await api.cancelShiftAsAdmin(shift.id);
      reload();
    });
  };

  return (
    <>
      <ManualShiftForm users={users} isBusy={isBusy} onAdd={(target) => void addShiftManually(target)} />

      {/* ブロック: 確定済みシフトの一覧 */}
      <h2>確定済みシフト</h2>
      {loadError && <div className="message message-error">{loadError}</div>}
      {shifts === null && !loadError && <p>読み込み中…</p>}
      <ConfirmedShiftList shifts={shifts ?? []} onCancel={(shift) => void confirmAndCancel(shift)} />
    </>
  );
}

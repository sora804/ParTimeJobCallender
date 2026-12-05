"use client";

// 管理画面の、シフトの取消・手動追加タブ。手動追加は提出期限後でもできる（満員・営業しない日・日曜はサーバーが拒否する）。

import { useState } from "react";
import { api } from "@/lib/api";
import { formatDateKey } from "@/lib/dates";
import { formatSlotLabel } from "@/lib/format";
import { buildSlotKey, DEFAULT_TIMES, SLOT_KIND_LABELS, SLOT_KINDS_IN_ORDER } from "@/lib/rules";
import type { Shift, SlotKind } from "@/lib/types";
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

  // ブロック: 手動追加フォームの入力状態（利用者は、選ぶまでは一覧の先頭）
  const [selectedEmail, setSelectedEmail] = useState<string | null>(null);
  const userEmail = selectedEmail ?? users[0]?.email ?? "";
  const [dateKey, setDateKey] = useState(() => formatDateKey(new Date()));
  const [slotKind, setSlotKind] = useState<SlotKind>("lunch");

  // 手動追加を実行する関数。時間はその枠の標準の時間にする。
  const addShiftManually = async (): Promise<void> => {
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
      {/* ブロック: 手動追加フォーム */}
      <div className="card">
        <strong>手動追加</strong>
        <label htmlFor="add-user">利用者</label>
        <select id="add-user" value={userEmail} onChange={(event) => setSelectedEmail(event.target.value)}>
          {users.map((user) => (
            <option key={user.email} value={user.email}>
              {user.name}
            </option>
          ))}
        </select>
        <label htmlFor="add-date">日付</label>
        <input id="add-date" type="date" value={dateKey} onChange={(event) => setDateKey(event.target.value)} />
        <label htmlFor="add-kind">枠</label>
        <select id="add-kind" value={slotKind} onChange={(event) => setSlotKind(event.target.value as SlotKind)}>
          {SLOT_KINDS_IN_ORDER.map((kind) => (
            <option key={kind} value={kind}>
              {SLOT_KIND_LABELS[kind]}
            </option>
          ))}
        </select>
        <p>
          <button type="button" disabled={isBusy || !userEmail} onClick={() => void addShiftManually()}>
            追加する
          </button>
        </p>
      </div>

      {/* ブロック: 確定済みシフトの一覧と取消ボタン */}
      <h2>確定済みシフト</h2>
      {loadError && <div className="message message-error">{loadError}</div>}
      {shifts === null && !loadError && <p>読み込み中…</p>}
      {shifts?.map((shift) => (
        <div key={shift.id} className="row-between card">
          <span>
            {formatSlotLabel(shift.slot_key)}　{shift.user_name}　{shift.start_time}〜{shift.end_time}
          </span>
          <button type="button" className="button-danger" onClick={() => void confirmAndCancel(shift)}>
            取消
          </button>
        </div>
      ))}
    </>
  );
}

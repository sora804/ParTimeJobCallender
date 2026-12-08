"use client";

// 管理画面の、シフトの手動追加フォーム。入力だけを持ち、送信は呼び出し側が行う。

import { useState } from "react";
import { formatDateKey } from "@/lib/dates";
import { SLOT_KIND_LABELS, SLOT_KINDS_IN_ORDER } from "@/lib/rules";
import type { SlotKind, User } from "@/lib/types";

/** 手動追加する対象。 */
export type ManualShiftTarget = { userEmail: string; dateKey: string; slotKind: SlotKind };

type ManualShiftFormProps = {
  /** 選べる利用者。 */
  users: User[];
  /** 操作中で、押せないか。 */
  isBusy: boolean;
  /** 「追加する」を押したときの処理。 */
  onAdd: (target: ManualShiftTarget) => void;
};

// 手動追加フォームを表示するコンポーネント。
// props: ManualShiftFormProps 利用者の一覧、操作中か、追加の処理。
// 戻り値: JSX 利用者・日付・枠の入力欄と、追加ボタン。
export function ManualShiftForm({ users, isBusy, onAdd }: ManualShiftFormProps) {
  // ブロック: 入力状態（利用者は、選ぶまでは一覧の先頭）
  const [selectedEmail, setSelectedEmail] = useState<string | null>(null);
  const userEmail = selectedEmail ?? users[0]?.email ?? "";
  const [dateKey, setDateKey] = useState(() => formatDateKey(new Date()));
  const [slotKind, setSlotKind] = useState<SlotKind>("lunch");

  return (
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
        <button type="button" disabled={isBusy || !userEmail} onClick={() => onAdd({ userEmail, dateKey, slotKind })}>
          追加する
        </button>
      </p>
    </div>
  );
}

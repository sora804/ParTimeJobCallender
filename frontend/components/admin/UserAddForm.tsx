"use client";

// 管理画面の、許可リストへの追加フォーム。入力だけを持ち、送信は呼び出し側が行う。

import { useState } from "react";
import { ROLE_LABELS } from "@/lib/rules";
import type { Role } from "@/lib/types";

/** 追加する利用者。 */
export type NewUser = { email: string; name: string; role: Role };

type UserAddFormProps = {
  /** 操作中で、押せないか。 */
  isBusy: boolean;
  /** 「追加する」を押したときの処理。成功したら true を返すと、メールと名前の入力欄を空にする。 */
  onAdd: (newUser: NewUser) => Promise<boolean>;
};

// 許可リストへの追加フォームを表示するコンポーネント。
// props: UserAddFormProps 操作中か、追加の処理。
// 戻り値: JSX メール・名前・ロールの入力欄と、追加ボタン。
export function UserAddForm({ isBusy, onAdd }: UserAddFormProps) {
  // ブロック: 入力状態
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [role, setRole] = useState<Role>("worker");

  // 追加を実行する関数。成功したらメールと名前を空にする（ロールは続けて同じものを使えるよう残す）。
  const submitNewUser = async (): Promise<void> => {
    if (!(await onAdd({ email, name, role }))) return;
    setEmail("");
    setName("");
  };

  return (
    <div className="card">
      <strong>追加</strong>
      <label htmlFor="user-email">メールアドレス（@gmail.com）</label>
      <input id="user-email" type="email" value={email} onChange={(event) => setEmail(event.target.value)} />
      <label htmlFor="user-name">名前</label>
      <input id="user-name" value={name} onChange={(event) => setName(event.target.value)} />
      <label htmlFor="user-role">ロール</label>
      <select id="user-role" value={role} onChange={(event) => setRole(event.target.value as Role)}>
        <option value="worker">{ROLE_LABELS.worker}</option>
        <option value="manager">{ROLE_LABELS.manager}</option>
      </select>
      <p>
        <button type="button" disabled={isBusy} onClick={() => void submitNewUser()}>
          追加する
        </button>
      </p>
    </div>
  );
}

"use client";

// 管理画面の、許可リスト管理タブ。@gmail.com のみ登録できる（サーバーが検証する）。

import { useState } from "react";
import { api } from "@/lib/api";
import { ROLE_LABELS } from "@/lib/rules";
import type { Role } from "@/lib/types";
import { useApiAction, type ReportError } from "@/lib/useApiAction";
import { useFetch } from "@/lib/useFetch";

// 許可リスト管理タブを表示するコンポーネント。
// props: { onError: ReportError } 失敗を親に伝える関数。
// 戻り値: JSX 追加フォームと、利用者の一覧。
export function UsersTab({ onError }: { onError: ReportError }) {
  // ブロック: 利用者の一覧を取得する（追加・削除のあとは取得し直す）
  const { data: users, error: loadError, reload } = useFetch("admin-users", () => api.listUsers());
  const { isBusy, runAction } = useApiAction(onError);

  // ブロック: 追加フォームの入力状態
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [role, setRole] = useState<Role>("worker");

  // 追加を実行する関数。成功したら入力欄を空にする。
  const addUser = async (): Promise<void> => {
    await runAction(async () => {
      await api.addUser({ email, name, role });
      setEmail("");
      setName("");
      reload();
    });
  };

  // 削除を実行する関数。
  // targetEmail: string 削除する利用者のメール。
  const removeUser = async (targetEmail: string): Promise<void> => {
    await runAction(async () => {
      await api.removeUser(targetEmail);
      reload();
    });
  };

  return (
    <>
      {/* ブロック: 追加フォーム */}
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
          <button type="button" disabled={isBusy} onClick={() => void addUser()}>
            追加する
          </button>
        </p>
      </div>

      {/* ブロック: 登録済みの利用者の一覧と削除ボタン */}
      <h2>登録済み</h2>
      {loadError && <div className="message message-error">{loadError}</div>}
      {users === null && !loadError && <p>読み込み中…</p>}
      {users?.map((listedUser) => (
        <div key={listedUser.email} className="row-between card">
          <span>
            {listedUser.name}　<span className="muted">{listedUser.email}</span>
            <span className="badge">{ROLE_LABELS[listedUser.role]}</span>
          </span>
          {/* 店長・管理人は削除できないようにする（管理できる人がいなくなるのを防ぐ。サーバーも拒否する） */}
          <button
            type="button"
            className="button-danger"
            disabled={listedUser.role === "manager"}
            onClick={() => void removeUser(listedUser.email)}
          >
            削除
          </button>
        </div>
      ))}
    </>
  );
}

"use client";

// 管理画面の、許可リスト管理タブ。@gmail.com のみ登録できる（サーバーが検証する）。
// 追加フォームと一覧は別の部品に分ける（1ファイル1目的にするため）。ここは取得と送信だけを行う。

import { RegisteredUserList } from "@/components/admin/RegisteredUserList";
import { UserAddForm, type NewUser } from "@/components/admin/UserAddForm";
import { api } from "@/lib/api";
import { useApiAction, type ReportError } from "@/lib/useApiAction";
import { useFetch } from "@/lib/useFetch";

// 許可リスト管理タブを表示するコンポーネント。
// props: { onError: ReportError } 失敗を親に伝える関数。
// 戻り値: JSX 追加フォームと、利用者の一覧。
export function UsersTab({ onError }: { onError: ReportError }) {
  // ブロック: 利用者の一覧を取得する（追加・削除のあとは取得し直す）
  const { data: users, error: loadError, reload } = useFetch("admin-users", () => api.listUsers());
  const { isBusy, runAction } = useApiAction(onError);

  // 追加を実行する関数。
  // newUser: NewUser 追加する利用者。
  // 戻り値: Promise<boolean> 成功なら true。
  const addUser = (newUser: NewUser): Promise<boolean> =>
    runAction(async () => {
      await api.addUser(newUser);
      reload();
    });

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
      <UserAddForm isBusy={isBusy} onAdd={addUser} />

      {/* ブロック: 登録済みの利用者の一覧 */}
      <h2>登録済み</h2>
      {loadError && <div className="message message-error">{loadError}</div>}
      {users === null && !loadError && <p>読み込み中…</p>}
      <RegisteredUserList users={users ?? []} onRemove={(email) => void removeUser(email)} />
    </>
  );
}

"use client";

// 管理画面の、登録済みの利用者の一覧と「削除」ボタン。

import { ROLE_LABELS } from "@/lib/rules";
import type { User } from "@/lib/types";

type RegisteredUserListProps = {
  /** 表示する利用者。 */
  users: User[];
  /** 「削除」を押したときの処理。削除する利用者のメールを渡す。 */
  onRemove: (email: string) => void;
};

// 登録済みの利用者の一覧を表示するコンポーネント。
// props: RegisteredUserListProps 利用者の一覧、削除の処理。
// 戻り値: JSX 利用者ごとの名前・メール・ロールと削除ボタン。
export function RegisteredUserList({ users, onRemove }: RegisteredUserListProps) {
  return (
    <>
      {users.map((listedUser) => (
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
            onClick={() => onRemove(listedUser.email)}
          >
            削除
          </button>
        </div>
      ))}
    </>
  );
}

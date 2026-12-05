"use client";

// 管理画面（店長・管理人のみ）。枠の人数調整、シフトの取消・手動追加、許可リスト、営業しない日を扱う。
// 画面を隠すのは見た目上の案内で、権限の最終確認はバックエンドが全APIで行う（バイトが呼ぶと 403）。
// 各タブの中身は components/admin/ に分ける（1ファイル1目的にするため）。

import { useState } from "react";
import { CapacityTab } from "@/components/admin/CapacityTab";
import { ClosedDaysTab } from "@/components/admin/ClosedDaysTab";
import { ShiftsTab } from "@/components/admin/ShiftsTab";
import { UsersTab } from "@/components/admin/UsersTab";
import { useAuth } from "@/lib/auth";
import type { ReportError } from "@/lib/useApiAction";

type TabName = "capacity" | "shifts" | "users" | "closedDays";

/** タブの表示名。並び順がそのままタブの並び順になる。 */
const TAB_LABELS: Record<TabName, string> = {
  capacity: "枠の人数",
  shifts: "シフト",
  users: "許可リスト",
  closedDays: "営業しない日",
};

/** タブ名から、そのタブの中身を表示するコンポーネントへの対応表。 */
const TAB_CONTENTS: Record<TabName, (props: { onError: ReportError }) => React.JSX.Element> = {
  capacity: CapacityTab,
  shifts: ShiftsTab,
  users: UsersTab,
  closedDays: ClosedDaysTab,
};

// 管理画面を表示するコンポーネント。店長・管理人以外には案内だけを出す。
// 戻り値: JSX タブの切り替えと、選んだタブの中身。
export default function AdminPage() {
  const { user } = useAuth();
  const [currentTab, setCurrentTab] = useState<TabName>("capacity");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // ブロック: 店長・管理人以外には何も操作させない
  if (user?.role !== "manager") {
    return <div className="message message-error">この画面は店長・管理人のみ利用できます。</div>;
  }

  // タブを切り替える関数。前のタブのエラー表示は消す。
  // tabName: TabName 切り替え先のタブ。
  const switchTab = (tabName: TabName): void => {
    setCurrentTab(tabName);
    setErrorMessage(null);
  };

  const CurrentTabContent = TAB_CONTENTS[currentTab];
  return (
    <>
      <h1>管理画面</h1>
      <div className="tabs">
        {(Object.keys(TAB_LABELS) as TabName[]).map((tabName) => (
          <button
            key={tabName}
            type="button"
            className={currentTab === tabName ? "is-current" : ""}
            onClick={() => switchTab(tabName)}
          >
            {TAB_LABELS[tabName]}
          </button>
        ))}
      </div>
      {errorMessage && <div className="message message-error">{errorMessage}</div>}

      <CurrentTabContent onError={setErrorMessage} />
    </>
  );
}

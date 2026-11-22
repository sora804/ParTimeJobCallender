"use client";

// トップ画面。各画面へのメニュー。管理画面は店長・管理人のみ表示する。

import Link from "next/link";
import { useAuth } from "@/lib/auth";

export default function TopPage() {
  const { user } = useAuth();

  return (
    <>
      <h1>メニュー</h1>
      <div className="menu-list">
        <Link href="/submit">シフト提出</Link>
        <Link href="/change">シフト変更</Link>
        <Link href="/schedule">シフト表</Link>
        <Link href="/income">予想収入</Link>
        {user?.role === "manager" && <Link href="/admin">管理画面</Link>}
      </div>
    </>
  );
}

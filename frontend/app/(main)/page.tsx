"use client";

// トップ画面。各画面へのメニュー。管理画面は店長・管理人のみ表示する。

import Link from "next/link";
import { useAuth } from "@/lib/auth";
import { listVisibleNavItems, TOP_PATH } from "@/lib/navigation";

// トップ画面を表示するコンポーネント。
// 戻り値: JSX 各画面へのリンクの一覧（トップ自身は除く）。
export default function TopPage() {
  const { user } = useAuth();

  // ブロック: 役割に応じたメニューから、トップ自身を除く（未ログインの間は何も出さない）
  const menuItems = user ? listVisibleNavItems(user.role).filter((item) => item.href !== TOP_PATH) : [];

  return (
    <>
      <h1>メニュー</h1>
      <div className="menu-list">
        {menuItems.map((item) => (
          <Link key={item.href} href={item.href}>
            {item.label}
          </Link>
        ))}
      </div>
    </>
  );
}

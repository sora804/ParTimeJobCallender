"use client";

// ログイン後の画面の共通枠（ヘッダーとメニュー）。未ログインならログイン画面へ戻す。
// なぜここで判定: ログイン後の全画面に同じ確認が要るため、route group の共通レイアウトにまとめる。
// この遷移は見た目上の案内にすぎない。認可の最終判断はバックエンド(FastAPI)で行う（docs/API境界の案.md）。

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, type ReactNode } from "react";
import { useAuth } from "@/lib/auth";

type NavItem = { href: string; label: string; managerOnly?: boolean };

const NAV_ITEMS: NavItem[] = [
  { href: "/", label: "トップ" },
  { href: "/submit", label: "シフト提出" },
  { href: "/change", label: "シフト変更" },
  { href: "/schedule", label: "シフト表" },
  { href: "/income", label: "予想収入" },
  { href: "/admin", label: "管理画面", managerOnly: true },
];

export default function MainLayout({ children }: { children: ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const { user, status, logout } = useAuth();

  // ブロック: ログイン確認が終わって未ログインなら、ログイン画面へ移動する
  useEffect(() => {
    if (status === "ready" && !user) {
      router.replace("/login");
    }
  }, [status, user, router]);

  // ブロック: ログイン確認中は読み込み中の表示、未ログインは何も表示しない（秘密の画面を一瞬でも見せない）
  if (status === "loading") {
    return <main className="container">読み込み中…</main>;
  }
  if (!user) {
    return null;
  }

  // ブロック: 店長・管理人でなければ管理画面のメニューを出さない
  const visibleNavItems = NAV_ITEMS.filter((item) => !item.managerOnly || user.role === "manager");

  return (
    <>
      <header className="app-header">
        <div className="app-header-inner">
          <div className="app-header-top">
            <strong>シフト管理</strong>
            <div className="row">
              <span className="muted">
                {user.name}（{user.role === "manager" ? "店長・管理人" : "バイト"}）
              </span>
              <button
                type="button"
                className="button-secondary"
                onClick={() => {
                  void logout().then(() => router.replace("/login"));
                }}
              >
                ログアウト
              </button>
            </div>
          </div>
          <nav className="nav">
            {visibleNavItems.map((item) => (
              <Link key={item.href} href={item.href} className={pathname === item.href ? "is-current" : ""}>
                {item.label}
              </Link>
            ))}
          </nav>
        </div>
      </header>
      <main className="container">{children}</main>
    </>
  );
}

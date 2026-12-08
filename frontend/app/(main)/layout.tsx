"use client";

// ログイン後の画面の共通枠（ヘッダーとメニュー）。未ログインならログイン画面へ戻す。
// なぜここで判定: ログイン後の全画面に同じ確認が要るため、route group の共通レイアウトにまとめる。
// この遷移は見た目上の案内にすぎない。認可の最終判断はバックエンド(FastAPI)で行う（docs-JA/API境界の案.md）。

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, type ReactNode } from "react";
import { useAuth } from "@/lib/auth";
import { listVisibleNavItems } from "@/lib/navigation";
import { ROLE_LABELS } from "@/lib/rules";

/** ログイン画面のパス。未ログインのときと、ログアウトしたときに移動する。 */
const LOGIN_PATH = "/login";

// ログイン後の画面の共通枠を表示するコンポーネント。
// props: { children: ReactNode } 枠の中に表示する画面。
// 戻り値: JSX ヘッダー（名前・ログアウト・メニュー）と画面。ログイン確認中は読み込み中、未ログインは何も出さない。
export default function MainLayout({ children }: { children: ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const { user, status, logout } = useAuth();

  // ブロック: ログイン確認が終わって未ログインなら、ログイン画面へ移動する
  useEffect(() => {
    if (status === "ready" && !user) {
      router.replace(LOGIN_PATH);
    }
  }, [status, user, router]);

  // ブロック: ログイン確認中は読み込み中の表示、未ログインは何も表示しない（秘密の画面を一瞬でも見せない）
  if (status === "loading") {
    return <main className="container">読み込み中…</main>;
  }
  if (!user) {
    return null;
  }

  // ログアウトして、ログイン画面へ移動する関数。
  const logoutAndLeave = (): void => {
    void logout().then(() => router.replace(LOGIN_PATH));
  };

  return (
    <>
      <header className="app-header">
        <div className="app-header-inner">
          {/* ブロック: アプリ名と、ログイン中の利用者・ログアウト */}
          <div className="app-header-top">
            <strong>シフト管理</strong>
            <div className="row">
              <span className="muted">
                {user.name}（{ROLE_LABELS[user.role]}）
              </span>
              <button type="button" className="button-secondary" onClick={logoutAndLeave}>
                ログアウト
              </button>
            </div>
          </div>

          {/* ブロック: メニュー（店長・管理人でなければ管理画面を出さない） */}
          <nav className="nav">
            {listVisibleNavItems(user.role).map((item) => (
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

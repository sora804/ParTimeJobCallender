import type { Metadata } from "next";
import { AuthProvider } from "@/lib/auth";
import "./globals.css";

export const metadata: Metadata = {
  title: "シフト管理",
  description: "飲食店アルバイトのシフト提出・管理アプリ",
};

// 全画面共通のレイアウトを表示するコンポーネント。ログイン状態を全画面に渡す。
// なぜフォントを外部取得しない: 日本語のみのアプリで、OS標準の日本語フォントで足りるため（取得の待ちと失敗要因を減らす）。
// props: LayoutProps<"/"> 表示する画面（children）。
// 戻り値: JSX html と body で包んだ画面。
export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="ja">
      <body>
        <AuthProvider>{children}</AuthProvider>
      </body>
    </html>
  );
}

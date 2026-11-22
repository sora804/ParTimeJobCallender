import type { Metadata } from "next";
import { AuthProvider } from "@/lib/auth";
import "./globals.css";

export const metadata: Metadata = {
  title: "シフト管理",
  description: "飲食店アルバイトのシフト提出・管理アプリ",
};

// 全画面共通のレイアウト。
// なぜフォントを外部取得しない: 日本語のみのアプリで、OS標準の日本語フォントで足りるため（取得の待ちと失敗要因を減らす）。
export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="ja">
      <body>
        <AuthProvider>{children}</AuthProvider>
      </body>
    </html>
  );
}

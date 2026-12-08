import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  cacheComponents: true,
  partialPrefetching: true,
  // なぜ消す: 開発用の「N」インジケーターが画面の左下に出て、ポップアップの「戻る」ボタンなどと重なって見えるため。
  // 開発中のエラーはターミナルとエラーオーバーレイには出続ける。
  devIndicators: false,
  // なぜ手動検証にする: 開発中に出る「1 insight」（instant navigation の検証警告）を消すため。
  // この警告は、ログイン前は何も描画しない共通枠（app/(main)/layout.tsx）が原因で、ページ本体が検証から外れたと言っている。
  // 各ページに `instant = false` を書く案は、ページが "use client" のため書けず、この設定で全体をまとめて止める。
  experimental: {
    instantInsights: {
      validationLevel: "manual-warning",
    },
  },
  // `/api/*` をバックエンド(FastAPI)へ転送する（docs-JA/API境界の案.md の案B）。
  // なぜ転送: ブラウザからは同じオリジンに見えるため、CORSが要らず、セッションのCookieの設定も最小で済む。
  // バックエンドは外部に公開せず、この転送でだけ届くようにする。
  async rewrites() {
    const backendUrl = process.env.BACKEND_URL ?? "http://127.0.0.1:8000";
    return [{ source: "/api/:path*", destination: `${backendUrl}/:path*` }];
  },
};

export default nextConfig;

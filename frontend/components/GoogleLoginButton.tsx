"use client";

// 「Googleでログイン」ボタン。Google Identity Services（Google公式のログイン部品）を使う。
// 流れ（backend/README.md「ログインの流れ」）: ボタンを押す→GoogleがIDトークンを返す→このコンポーネントが onCredential に渡す
// →呼び出し側が `POST /auth/google` に送る。トークンの検証はサーバーが行う（ここでは何も信用しない）。
// なぜ公式の部品: トークンの取得は、Googleが提供する方法に従うのが前提で、自前で作れないため。

import { useEffect, useRef } from "react";

const GOOGLE_SCRIPT_URL = "https://accounts.google.com/gsi/client";

// Googleの部品が window に追加する最小限の型。
type GoogleAccounts = {
  id: {
    initialize: (options: { client_id: string; callback: (response: { credential: string }) => void }) => void;
    renderButton: (element: HTMLElement, options: Record<string, string>) => void;
  };
};

declare global {
  interface Window {
    google?: { accounts: GoogleAccounts };
  }
}

type GoogleLoginButtonProps = {
  /** Google Cloudのクライアント ID。 */
  clientId: string;
  /** GoogleからIDトークンを受け取ったときの処理。 */
  onCredential: (idToken: string) => void;
  /** 部品の読み込みに失敗したときの処理。 */
  onLoadError: () => void;
};

// Googleログインのボタンを表示するコンポーネント。
// props: GoogleLoginButtonProps クライアントID、トークンを受け取る処理、読み込み失敗の処理。
// 戻り値: JSX Googleが描画するボタンの置き場所。
export function GoogleLoginButton({ clientId, onCredential, onLoadError }: GoogleLoginButtonProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  // 最新の処理を参照するための入れ物（効果の再実行でボタンが作り直されるのを防ぐ）
  const handlersRef = useRef({ onCredential, onLoadError });
  useEffect(() => {
    handlersRef.current = { onCredential, onLoadError };
  });

  useEffect(() => {
    // ブロック: Googleの部品を初期化して、ボタンを描画する
    const renderGoogleButton = (): void => {
      const accounts = window.google?.accounts;
      if (!accounts || !containerRef.current) {
        handlersRef.current.onLoadError();
        return;
      }
      accounts.id.initialize({
        client_id: clientId,
        callback: (response) => handlersRef.current.onCredential(response.credential),
      });
      accounts.id.renderButton(containerRef.current, { theme: "outline", size: "large", text: "signin_with" });
    };

    // ブロック: すでに読み込み済みなら、そのまま描画する
    if (window.google?.accounts) {
      renderGoogleButton();
      return;
    }

    // ブロック: 未読み込みなら、スクリプトを読み込んでから描画する（失敗したら呼び出し側に知らせる）
    const script = document.createElement("script");
    script.src = GOOGLE_SCRIPT_URL;
    script.async = true;
    script.onload = renderGoogleButton;
    script.onerror = () => handlersRef.current.onLoadError();
    document.head.appendChild(script);
    return () => {
      script.onload = null;
      script.onerror = null;
    };
  }, [clientId]);

  return <div ref={containerRef} data-testid="google-login-button" />;
}

"use client";

// ログイン画面。Googleログイン（本番）と、開発用ログイン（開発中だけ）。
// ログインの正否はサーバーが決める。失敗したら、理由の種類（拒否・通信失敗・その他）に応じた案内を画面に出す。

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { GoogleLoginButton } from "@/components/GoogleLoginButton";
import { DevLoginPanel } from "@/components/login/DevLoginPanel";
import { useAuth } from "@/lib/auth";
import { describeLoginError } from "@/lib/loginError";
import { useIsLineBrowser } from "@/lib/useIsLineBrowser";

/** ログイン後に移動する画面のパス。 */
const HOME_PATH = "/";
/** 開発用ログインを有効にする、環境変数 NEXT_PUBLIC_DEV_LOGIN の値。 */
const DEV_LOGIN_ENABLED_VALUE = "1";

// ログイン画面を表示するコンポーネント。ログイン済みならトップ画面へ進める。
// 戻り値: JSX Googleログイン・開発用ログインのボタンと、失敗や案内の表示。
export default function LoginPage() {
  const router = useRouter();
  const { user, status, notice, loginWithDevEmail, loginWithGoogle } = useAuth();
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  // LINEのアプリ内ブラウザでは、Googleログインができないことがあるため、案内を出す
  const isInLineBrowser = useIsLineBrowser();

  const googleClientId = process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID ?? "";
  const isDevLoginEnabled = process.env.NEXT_PUBLIC_DEV_LOGIN === DEV_LOGIN_ENABLED_VALUE;

  // ブロック: ログイン済みなら、トップ画面へ進める
  useEffect(() => {
    if (user) router.replace(HOME_PATH);
  }, [user, router]);

  // ログイン処理を実行し、失敗したら案内文を出す関数。
  // login: () => Promise<void> 実際のログイン処理。
  const runLogin = async (login: () => Promise<void>): Promise<void> => {
    setErrorMessage(null);
    setIsSubmitting(true);
    try {
      await login();
    } catch (error) {
      setErrorMessage(describeLoginError(error));
    } finally {
      setIsSubmitting(false);
    }
  };

  if (status === "loading") {
    return <main className="container">読み込み中…</main>;
  }

  return (
    <main className="container">
      <h1>シフト管理</h1>

      {/* ブロック: ログインが切れて戻ってきたときの案内 */}
      {notice && <div className="message message-full">{notice}</div>}

      <div className="card">
        <p>許可された @gmail.com のアカウントでログインします。</p>

        {isInLineBrowser && (
          <div className="message message-full">
            LINEのアプリ内ブラウザでは、Googleログインができないことがあります。ログインできないときは、
            右上のメニューから「他のアプリで開く」を選び、Safari や Chrome で開いてください。
          </div>
        )}

        {/* ブロック: Googleログイン（クライアントIDが設定されているときだけ） */}
        {googleClientId && (
          <GoogleLoginButton
            clientId={googleClientId}
            onCredential={(idToken) => void runLogin(() => loginWithGoogle(idToken))}
            onLoadError={() =>
              setErrorMessage("Googleのログイン部品を読み込めませんでした。通信状況を確認して、ページを読み込み直してください。")
            }
          />
        )}
        {!googleClientId && !isDevLoginEnabled && (
          <div className="message message-error">ログインの設定がされていません。管理人に連絡してください。</div>
        )}

        {/* ブロック: 開発用ログイン（開発中だけ表示する） */}
        {isDevLoginEnabled && (
          <DevLoginPanel isDisabled={isSubmitting} onLogin={(email) => void runLogin(() => loginWithDevEmail(email))} />
        )}

        {/* ブロック: ログイン失敗の表示 */}
        {errorMessage && (
          <div className="message message-error" role="alert">
            {errorMessage}
          </div>
        )}
      </div>
    </main>
  );
}

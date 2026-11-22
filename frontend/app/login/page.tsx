"use client";

// ログイン画面。Googleログイン（本番）と、開発用ログイン（開発中だけ）。
// ログインの正否はサーバーが決める。失敗したら、理由の種類（拒否・通信失敗・その他）に応じた案内を画面に出す。

import { useRouter } from "next/navigation";
import { useEffect, useState, useSyncExternalStore } from "react";
import { GoogleLoginButton } from "@/components/GoogleLoginButton";
import { ApiError, describeError } from "@/lib/api";
import { useAuth } from "@/lib/auth";

/** 開発用ログインで選べる利用者。バックエンドの開発用データ(SHIFT_SEED_DEV_DATA)と同じ。 */
const DEV_LOGIN_USERS = [
  { label: "バイトとしてログイン", email: "tanaka.taro@gmail.com", isPrimary: true },
  { label: "店長・管理人としてログイン", email: "tencho.hanako@gmail.com", isPrimary: false },
];

// ログイン失敗の原因を、画面に出す案内文にする関数。
// なぜ拒否の理由を細かく出さない: 許可リストにいるかなどを外から推測されないよう、サーバーも理由を返さない（docs/backend）。
// error: unknown ログイン処理で起きたエラー。
// 戻り値: string 画面に出す案内文。
function describeLoginError(error: unknown): string {
  if (error instanceof ApiError && error.code === "login_denied") {
    return "ログインできませんでした。許可されている @gmail.com のアカウントか確認してください。心当たりがなければ、管理人に連絡してください。";
  }
  return describeError(error);
}

export default function LoginPage() {
  const router = useRouter();
  const { user, status, notice, loginWithDevEmail, loginWithGoogle } = useAuth();
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  // LINEのアプリ内ブラウザか確認する（Googleがログインを拒否することがあるため、案内を出す）。
  // なぜ useSyncExternalStore: サーバー側の描画では navigator が無いため、サーバーでは false、ブラウザでは実際の値、
  // と描画の食い違いなく切り替えられる。
  const isInLineBrowser = useSyncExternalStore(
    () => () => undefined,
    () => /\bLine\//i.test(navigator.userAgent),
    () => false,
  );

  const googleClientId = process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID ?? "";
  const isDevLoginEnabled = process.env.NEXT_PUBLIC_DEV_LOGIN === "1";

  // ブロック: ログイン済みなら、トップ画面へ進める
  useEffect(() => {
    if (user) router.replace("/");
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
          <div>
            <p className="muted">開発用ログイン（本番では表示されません）</p>
            <div className="row">
              {DEV_LOGIN_USERS.map((devUser) => (
                <button
                  key={devUser.email}
                  type="button"
                  className={devUser.isPrimary ? "" : "button-secondary"}
                  disabled={isSubmitting}
                  onClick={() => void runLogin(() => loginWithDevEmail(devUser.email))}
                >
                  {devUser.label}
                </button>
              ))}
            </div>
          </div>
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

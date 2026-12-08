"use client";

// ログイン状態を画面全体で共有する部品。
// なぜContextだけ: 状態管理のライブラリは使わない（docs-JA/frontend/技術スタック.md）。共有が要るのはログイン状態だけで、
// 画面ごとのデータは各画面が自分で取得するため、ライブラリを入れずに済む。
// ログインの正否はサーバーが決める。ここは結果（誰がログイン中か）を持つだけ。

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { api, setUnauthorizedHandler } from "./api";
import type { User } from "./types";

type AuthState = {
  /** ログイン中の利用者。未ログインなら null。 */
  user: User | null;
  /** 最初のログイン確認が終わるまで "loading"。 */
  status: "loading" | "ready";
  /** ログインが切れたときの案内文。ログイン画面に表示する。 */
  notice: string | null;
  /** 開発用ログイン。失敗したら ApiError を投げる。 */
  loginWithDevEmail: (email: string) => Promise<void>;
  /** Googleログイン。失敗したら ApiError を投げる。 */
  loginWithGoogle: (idToken: string) => Promise<void>;
  logout: () => Promise<void>;
};

const AuthContext = createContext<AuthState | null>(null);

// ログイン状態を提供するコンポーネント。アプリ全体を包む。
// children: ReactNode 包まれる画面。
// 戻り値: JSX ログイン状態を配下に渡すProvider。
export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [status, setStatus] = useState<"loading" | "ready">("loading");
  const [notice, setNotice] = useState<string | null>(null);

  // ブロック: 最初に、ログイン済みか（Cookieのセッションが有効か）をサーバーに確認する
  useEffect(() => {
    let cancelled = false;
    api
      .getCurrentUser()
      .then((currentUser) => {
        if (!cancelled) setUser(currentUser);
      })
      .catch(() => {
        // 401（未ログイン）も通信失敗も、画面上は「未ログイン」として扱いログイン画面へ進める
        if (!cancelled) setUser(null);
      })
      .finally(() => {
        if (!cancelled) setStatus("ready");
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // ブロック: どのAPI呼び出しでも、ログインが切れたら未ログインに戻して案内を出す
  useEffect(() => {
    setUnauthorizedHandler((error) => {
      setUser(null);
      setNotice(error.message);
    });
    return () => setUnauthorizedHandler(null);
  }, []);

  // ログインに成功した利用者を保存する関数。案内文は消す。
  // loggedInUser: User サーバーが返した利用者。
  const completeLogin = useCallback((loggedInUser: User): void => {
    setNotice(null);
    setUser(loggedInUser);
  }, []);

  // 開発用ログインをする関数。失敗したら ApiError を投げる。
  // email: string ログインするメール。
  const loginWithDevEmail = useCallback(
    async (email: string): Promise<void> => completeLogin(await api.loginWithDevEmail(email)),
    [completeLogin],
  );

  // Googleログインをする関数。失敗したら ApiError を投げる。
  // idToken: string Googleから受け取ったIDトークン。
  const loginWithGoogle = useCallback(
    async (idToken: string): Promise<void> => completeLogin(await api.loginWithGoogle(idToken)),
    [completeLogin],
  );

  // ログアウトする関数。サーバーへの通知に失敗しても、画面上は未ログインに戻す。
  const logout = useCallback(async (): Promise<void> => {
    try {
      await api.logout();
    } finally {
      setNotice(null);
      setUser(null);
    }
  }, []);

  const value = useMemo<AuthState>(
    () => ({ user, status, notice, loginWithDevEmail, loginWithGoogle, logout }),
    [user, status, notice, loginWithDevEmail, loginWithGoogle, logout],
  );
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

// ログイン状態を取り出すフック。
// 戻り値: AuthState ログイン状態と操作。Provider の外で呼ぶとエラーにする。
export function useAuth(): AuthState {
  const state = useContext(AuthContext);
  if (!state) {
    throw new Error("useAuth は AuthProvider の中で使ってください");
  }
  return state;
}

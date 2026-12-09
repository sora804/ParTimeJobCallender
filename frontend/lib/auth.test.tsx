// @vitest-environment jsdom
// ログイン状態の部品のテスト。最初の確認、ログイン、ログアウト、ログインが切れたとき。

import { act, render, renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it } from "vitest";
import { fail, installFakeApi, noContent, ok } from "@/tests/fakeApi";
import { WORKER_USER } from "@/tests/fixtures";
import { setUnauthorizedHandler } from "./api";
import { AuthProvider, useAuth } from "./auth";

afterEach(() => {
  setUnauthorizedHandler(null);
});

// 調べるフックを、ログイン状態の提供元で包む関数。
// props: { children: ReactNode } 包む中身。
// 戻り値: JSX AuthProvider で包んだ中身。
const wrapWithAuthProvider = ({ children }: { children: ReactNode }) => <AuthProvider>{children}</AuthProvider>;

describe("最初のログイン確認", () => {
  it("確認が終わるまでは loading で、ログイン済みなら利用者が入る", async () => {
    installFakeApi({ "GET /auth/me": () => ok(WORKER_USER) });
    const { result } = renderHook(() => useAuth(), { wrapper: wrapWithAuthProvider });
    expect(result.current.status).toBe("loading");

    await waitFor(() => expect(result.current.status).toBe("ready"));
    expect(result.current.user).toEqual(WORKER_USER);
  });

  it("未ログイン(401)なら、利用者は null で ready になる", async () => {
    installFakeApi({ "GET /auth/me": () => fail(401, "not_logged_in", "ログインしてください") });
    const { result } = renderHook(() => useAuth(), { wrapper: wrapWithAuthProvider });

    await waitFor(() => expect(result.current.status).toBe("ready"));
    expect(result.current.user).toBeNull();
    // 未ログインの確認では、案内文を出さない
    expect(result.current.notice).toBeNull();
  });

  it("通信に失敗しても、未ログインとして ready になる（画面が止まらない）", async () => {
    installFakeApi({ "GET /auth/me": () => fail(502, "unknown_error", "エラー") });
    const { result } = renderHook(() => useAuth(), { wrapper: wrapWithAuthProvider });

    await waitFor(() => expect(result.current.status).toBe("ready"));
    expect(result.current.user).toBeNull();
  });
});

describe("ログイン", () => {
  it("開発用ログインに成功すると、利用者が入る", async () => {
    const fake = installFakeApi({
      "GET /auth/me": () => fail(401, "not_logged_in", "ログインしてください"),
      "POST /auth/dev-login": () => ok(WORKER_USER),
    });
    const { result } = renderHook(() => useAuth(), { wrapper: wrapWithAuthProvider });
    await waitFor(() => expect(result.current.status).toBe("ready"));

    await act(async () => {
      await result.current.loginWithDevEmail(WORKER_USER.email);
    });

    expect(result.current.user).toEqual(WORKER_USER);
    expect(fake.calls.at(-1)?.body).toEqual({ email: WORKER_USER.email });
  });

  it("Googleログインは、IDトークンを id_token として送る", async () => {
    const fake = installFakeApi({
      "GET /auth/me": () => fail(401, "not_logged_in", "ログインしてください"),
      "POST /auth/google": () => ok(WORKER_USER),
    });
    const { result } = renderHook(() => useAuth(), { wrapper: wrapWithAuthProvider });
    await waitFor(() => expect(result.current.status).toBe("ready"));

    await act(async () => {
      await result.current.loginWithGoogle("google-token");
    });

    expect(fake.calls.at(-1)?.body).toEqual({ id_token: "google-token" });
    expect(result.current.user).toEqual(WORKER_USER);
  });

  it("拒否されたらエラーが投げられ、未ログインのまま", async () => {
    installFakeApi({
      "GET /auth/me": () => fail(401, "not_logged_in", "ログインしてください"),
      "POST /auth/dev-login": () => fail(403, "login_denied", "利用できません"),
    });
    const { result } = renderHook(() => useAuth(), { wrapper: wrapWithAuthProvider });
    await waitFor(() => expect(result.current.status).toBe("ready"));

    let thrown: unknown;
    await act(async () => {
      thrown = await result.current.loginWithDevEmail("x@gmail.com").catch((error) => error);
    });

    expect(thrown).toMatchObject({ code: "login_denied" });
    expect(result.current.user).toBeNull();
  });
});

describe("ログアウト", () => {
  it("サーバーに通知して、未ログインに戻す", async () => {
    const fake = installFakeApi({
      "GET /auth/me": () => ok(WORKER_USER),
      "POST /auth/logout": () => noContent(),
    });
    const { result } = renderHook(() => useAuth(), { wrapper: wrapWithAuthProvider });
    await waitFor(() => expect(result.current.user).not.toBeNull());

    await act(async () => {
      await result.current.logout();
    });

    expect(result.current.user).toBeNull();
    expect(fake.calls.some((call) => call.path === "/auth/logout")).toBe(true);
  });

  it("サーバーへの通知に失敗しても、画面上は未ログインに戻す", async () => {
    installFakeApi({
      "GET /auth/me": () => ok(WORKER_USER),
      "POST /auth/logout": () => fail(500, "unknown_error", "エラー"),
    });
    const { result } = renderHook(() => useAuth(), { wrapper: wrapWithAuthProvider });
    await waitFor(() => expect(result.current.user).not.toBeNull());

    await act(async () => {
      await result.current.logout().catch(() => undefined);
    });

    expect(result.current.user).toBeNull();
  });
});

describe("ログインが切れたとき", () => {
  it("どのAPIでも401になったら、未ログインに戻して案内文を残す", async () => {
    installFakeApi({
      "GET /auth/me": () => ok(WORKER_USER),
      "GET /income": () => fail(401, "session_expired", "ログインの有効期限が切れました。もう一度ログインしてください"),
    });
    const { result } = renderHook(() => useAuth(), { wrapper: wrapWithAuthProvider });
    await waitFor(() => expect(result.current.user).not.toBeNull());

    const { api } = await import("./api");
    await act(async () => {
      await api.getIncome().catch(() => undefined);
    });

    expect(result.current.user).toBeNull();
    expect(result.current.notice).toBe("ログインの有効期限が切れました。もう一度ログインしてください");
  });

  it("次にログインに成功すると、案内文は消える", async () => {
    installFakeApi({
      "GET /auth/me": () => ok(WORKER_USER),
      "GET /income": () => fail(401, "session_expired", "期限切れです"),
      "POST /auth/dev-login": () => ok(WORKER_USER),
    });
    const { result } = renderHook(() => useAuth(), { wrapper: wrapWithAuthProvider });
    await waitFor(() => expect(result.current.user).not.toBeNull());
    const { api } = await import("./api");
    await act(async () => {
      await api.getIncome().catch(() => undefined);
    });
    expect(result.current.notice).toBe("期限切れです");

    await act(async () => {
      await result.current.loginWithDevEmail(WORKER_USER.email);
    });

    expect(result.current.notice).toBeNull();
    expect(result.current.user).toEqual(WORKER_USER);
  });

  it("画面が無くなったら、401の処理の登録を解除する", async () => {
    installFakeApi({
      "GET /auth/me": () => ok(WORKER_USER),
      "GET /income": () => fail(401, "session_expired", "期限切れです"),
    });
    const { unmount } = render(<AuthProvider>中身</AuthProvider>);
    await waitFor(() => undefined);
    unmount();

    const { api } = await import("./api");
    // 解除されていれば、例外なく失敗だけが返る（古い画面の状態は更新されない）
    await expect(api.getIncome()).rejects.toMatchObject({ code: "session_expired" });
  });
});

describe("useAuth", () => {
  it("AuthProvider の外で使うとエラー", () => {
    expect(() => renderHook(() => useAuth())).toThrow("AuthProvider");
  });
});

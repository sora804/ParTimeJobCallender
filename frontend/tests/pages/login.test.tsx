// @vitest-environment jsdom
// ログイン画面（成功・失敗の表示）、ログイン後の共通枠、トップ画面のテスト。

import { fireEvent, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, onTestFinished, vi } from "vitest";
import LoginPage from "@/app/login/page";
import MainLayout from "@/app/(main)/layout";
import TopPage from "@/app/(main)/page";
import { fail, noContent, ok } from "../fakeApi";
import { MANAGER_USER, WORKER_USER } from "../fixtures";
import { navigationState, routerMock } from "../mocks";
import { renderLoggedIn, renderLoggedOut, setupFixedNow } from "../helpers";

setupFixedNow();

// ブラウザの種類(userAgent)を差し替える関数。テストが終わると元に戻す。
// なぜ defineProperty: userAgent は navigator の原型にある読み取り専用の値で、spyOn では差し替えられないため。
// userAgent: string 差し替える値。
function stubUserAgent(userAgent: string): void {
  // 画面のコードが読む navigator と、jsdomの window.navigator が別物の場合があるため、両方を差し替える
  const targets = [...new Set([globalThis.navigator, window.navigator])];
  const originals = targets.map((target) => Object.getOwnPropertyDescriptor(target, "userAgent"));
  targets.forEach((target) => Object.defineProperty(target, "userAgent", { value: userAgent, configurable: true }));
  onTestFinished(() => {
    targets.forEach((target, index) => {
      const original = originals[index];
      if (original) Object.defineProperty(target, "userAgent", original);
      else delete (target as { userAgent?: string }).userAgent;
    });
  });
}

const LOGIN_DENIED_TEXT = "ログインできませんでした。許可されている @gmail.com のアカウントか確認してください。";

describe("ログイン画面", () => {
  it("開発用ログインが有効なら、2つのボタンを出す", async () => {
    vi.stubEnv("NEXT_PUBLIC_DEV_LOGIN", "1");
    renderLoggedOut(<LoginPage />);
    expect(await screen.findByRole("button", { name: "バイトとしてログイン" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "店長・管理人としてログイン" })).toBeTruthy();
  });

  it("開発用ログインが無効なら、ボタンを出さず、設定がない旨を出す（本番の状態）", async () => {
    vi.stubEnv("NEXT_PUBLIC_DEV_LOGIN", "");
    vi.stubEnv("NEXT_PUBLIC_GOOGLE_CLIENT_ID", "");
    renderLoggedOut(<LoginPage />);
    expect(await screen.findByText("ログインの設定がされていません。管理人に連絡してください。")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "バイトとしてログイン" })).toBeNull();
  });

  it("ログイン確認が終わるまでは「読み込み中」を出す", () => {
    vi.stubEnv("NEXT_PUBLIC_DEV_LOGIN", "1");
    renderLoggedOut(<LoginPage />);
    expect(screen.getByText("読み込み中…")).toBeTruthy();
  });

  it("ボタンを押すと、そのメールでログインを依頼し、成功したらトップ画面へ進む", async () => {
    vi.stubEnv("NEXT_PUBLIC_DEV_LOGIN", "1");
    const { calls } = renderLoggedOut(<LoginPage />, {
      routes: { "POST /auth/dev-login": () => ok(WORKER_USER) },
    });

    fireEvent.click(await screen.findByRole("button", { name: "バイトとしてログイン" }));

    await waitFor(() => expect(routerMock.replace).toHaveBeenCalledWith("/"));
    expect(calls.find((call) => call.path === "/auth/dev-login")?.body).toEqual({ email: WORKER_USER.email });
  });

  it("店長・管理人ボタンは、店長のメールでログインを依頼する", async () => {
    vi.stubEnv("NEXT_PUBLIC_DEV_LOGIN", "1");
    const { calls } = renderLoggedOut(<LoginPage />, {
      routes: { "POST /auth/dev-login": () => ok(MANAGER_USER) },
    });

    fireEvent.click(await screen.findByRole("button", { name: "店長・管理人としてログイン" }));

    await waitFor(() => expect(routerMock.replace).toHaveBeenCalledWith("/"));
    expect(calls.find((call) => call.path === "/auth/dev-login")?.body).toEqual({ email: MANAGER_USER.email });
  });

  it("すでにログイン済みなら、ログイン画面を見せずトップ画面へ進める", async () => {
    vi.stubEnv("NEXT_PUBLIC_DEV_LOGIN", "1");
    renderLoggedOut(<LoginPage />, { routes: { "GET /auth/me": () => ok(WORKER_USER) } });
    await waitFor(() => expect(routerMock.replace).toHaveBeenCalledWith("/"));
  });
});

describe("ログインに失敗したとき（画面に出る内容）", () => {
  it("拒否(403 login_denied)なら、アカウントの確認と管理人への連絡を案内する。トップへは進まない", async () => {
    vi.stubEnv("NEXT_PUBLIC_DEV_LOGIN", "1");
    renderLoggedOut(<LoginPage />, {
      routes: { "POST /auth/dev-login": () => fail(403, "login_denied", "利用できません") },
    });

    fireEvent.click(await screen.findByRole("button", { name: "バイトとしてログイン" }));

    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain(LOGIN_DENIED_TEXT);
    expect(alert.textContent).toContain("管理人に連絡してください");
    expect(alert.className).toContain("message-error");
    expect(routerMock.replace).not.toHaveBeenCalled();
  });

  it("拒否の理由は、サーバーも返さないので、画面にも出さない", async () => {
    vi.stubEnv("NEXT_PUBLIC_DEV_LOGIN", "1");
    renderLoggedOut(<LoginPage />, {
      routes: { "POST /auth/dev-login": () => fail(403, "login_denied", "利用できません") },
    });

    fireEvent.click(await screen.findByRole("button", { name: "バイトとしてログイン" }));

    const alert = await screen.findByRole("alert");
    expect(alert.textContent).not.toMatch(/許可リスト|メール未確認|gmail以外/);
  });

  it("通信に失敗したら、通信の失敗として案内する（拒否と区別する）", async () => {
    vi.stubEnv("NEXT_PUBLIC_DEV_LOGIN", "1");
    renderLoggedOut(<LoginPage />, {
      routes: { "POST /auth/dev-login": () => Promise.reject(new TypeError("Failed to fetch")) },
    });

    fireEvent.click(await screen.findByRole("button", { name: "バイトとしてログイン" }));

    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain("通信に失敗しました");
    expect(alert.textContent).not.toContain(LOGIN_DENIED_TEXT);
  });

  it("サーバーの想定外のエラー(500)には、汎用の案内を出す", async () => {
    vi.stubEnv("NEXT_PUBLIC_DEV_LOGIN", "1");
    renderLoggedOut(<LoginPage />, {
      routes: { "POST /auth/dev-login": () => ({ status: 500, body: "<html>error</html>" }) },
    });

    fireEvent.click(await screen.findByRole("button", { name: "バイトとしてログイン" }));

    expect((await screen.findByRole("alert")).textContent).toContain("もう一度お試しください");
  });

  it("失敗のあとにもう一度押して成功したら、エラー表示は消える", async () => {
    vi.stubEnv("NEXT_PUBLIC_DEV_LOGIN", "1");
    let attempts = 0;
    renderLoggedOut(<LoginPage />, {
      routes: {
        "POST /auth/dev-login": () => {
          attempts += 1;
          return attempts === 1 ? fail(403, "login_denied", "利用できません") : ok(WORKER_USER);
        },
      },
    });
    const button = await screen.findByRole("button", { name: "バイトとしてログイン" });

    fireEvent.click(button);
    await screen.findByRole("alert");
    fireEvent.click(button);

    await waitFor(() => expect(screen.queryByRole("alert")).toBeNull());
    await waitFor(() => expect(routerMock.replace).toHaveBeenCalledWith("/"));
  });

  it("ログイン処理の最中は、ボタンを押せない（二重送信を防ぐ）", async () => {
    vi.stubEnv("NEXT_PUBLIC_DEV_LOGIN", "1");
    // 止めておいた応答・操作を終わらせる関数。中身は後で入れる。
    let release: () => void = () => undefined;
    renderLoggedOut(<LoginPage />, {
      routes: {
        "POST /auth/dev-login": () =>
          new Promise((resolve) => {
            release = () => resolve(ok(WORKER_USER));
          }),
      },
    });
    const button = (await screen.findByRole("button", { name: "バイトとしてログイン" })) as HTMLButtonElement;

    fireEvent.click(button);

    await waitFor(() => expect(button.disabled).toBe(true));
    release();
    await waitFor(() => expect(routerMock.replace).toHaveBeenCalledWith("/"));
  });

  it("ログインが切れて戻ってきたときは、案内文を出す", async () => {
    vi.stubEnv("NEXT_PUBLIC_DEV_LOGIN", "1");
    // ログイン済みでログイン画面を開く→別のAPIで401になる、という流れは auth.test.tsx で確認済み。ここでは表示だけ確認する
    const { calls } = renderLoggedOut(<LoginPage />, {
      routes: { "GET /auth/me": () => ok(WORKER_USER), "GET /income": () => fail(401, "session_expired", "ログインの有効期限が切れました。もう一度ログインしてください") },
    });
    await waitFor(() => expect(calls.length).toBeGreaterThan(0));
    const { api } = await import("@/lib/api");
    await api.getIncome().catch(() => undefined);

    expect(await screen.findByText("ログインの有効期限が切れました。もう一度ログインしてください")).toBeTruthy();
  });
});

describe("LINEのアプリ内ブラウザ", () => {
  it("LINEのアプリ内ブラウザなら、外部ブラウザで開く案内を出す", async () => {
    vi.stubEnv("NEXT_PUBLIC_DEV_LOGIN", "1");
    stubUserAgent("Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Line/14.0.0");
    renderLoggedOut(<LoginPage />);
    expect(await screen.findByText(/LINEのアプリ内ブラウザでは、Googleログインができないことがあります/)).toBeTruthy();
  });

  it("ふつうのブラウザでは、案内を出さない", async () => {
    vi.stubEnv("NEXT_PUBLIC_DEV_LOGIN", "1");
    stubUserAgent("Mozilla/5.0 (Windows NT 10.0) Chrome/120.0");
    renderLoggedOut(<LoginPage />);
    await screen.findByRole("button", { name: "バイトとしてログイン" });
    expect(screen.queryByText(/LINEのアプリ内ブラウザ/)).toBeNull();
  });
});

describe("Googleログイン", () => {
  it("クライアントIDが設定されていれば、Googleのボタンの置き場所を出す", async () => {
    vi.stubEnv("NEXT_PUBLIC_GOOGLE_CLIENT_ID", "client-123");
    vi.stubEnv("NEXT_PUBLIC_DEV_LOGIN", "");
    window.google = {
      accounts: { id: { initialize: vi.fn(), renderButton: vi.fn() } },
    };
    renderLoggedOut(<LoginPage />);

    expect(await screen.findByTestId("google-login-button")).toBeTruthy();
    expect(screen.queryByText("ログインの設定がされていません。管理人に連絡してください。")).toBeNull();
    delete window.google;
  });

  it("Googleから受け取ったIDトークンを、サーバーに送ってログインする。拒否されたら案内を出す", async () => {
    vi.stubEnv("NEXT_PUBLIC_GOOGLE_CLIENT_ID", "client-123");
    vi.stubEnv("NEXT_PUBLIC_DEV_LOGIN", "");
    const initialize = vi.fn();
    window.google = { accounts: { id: { initialize, renderButton: vi.fn() } } };
    const { calls } = renderLoggedOut(<LoginPage />, {
      routes: { "POST /auth/google": () => fail(403, "login_denied", "利用できません") },
    });
    await screen.findByTestId("google-login-button");

    initialize.mock.calls[0][0].callback({ credential: "id-token-abc" });

    expect((await screen.findByRole("alert")).textContent).toContain(LOGIN_DENIED_TEXT);
    expect(calls.find((call) => call.path === "/auth/google")?.body).toEqual({ id_token: "id-token-abc" });
    delete window.google;
  });

  it("Googleの部品を読み込めなかったら、通信状況の確認を案内する", async () => {
    vi.stubEnv("NEXT_PUBLIC_GOOGLE_CLIENT_ID", "client-123");
    vi.stubEnv("NEXT_PUBLIC_DEV_LOGIN", "");
    delete window.google;
    document.head.querySelectorAll("script").forEach((script) => script.remove());
    renderLoggedOut(<LoginPage />);
    await screen.findByTestId("google-login-button");

    (document.head.querySelector("script") as HTMLScriptElement).onerror?.(new Event("error"));

    expect((await screen.findByRole("alert")).textContent).toContain("Googleのログイン部品を読み込めませんでした");
  });
});

describe("ログイン後の共通枠", () => {
  it("確認中は「読み込み中」を出し、本文は出さない", () => {
    renderLoggedOut(
      <MainLayout>
        <p>秘密の画面</p>
      </MainLayout>,
    );
    expect(screen.getByText("読み込み中…")).toBeTruthy();
    expect(screen.queryByText("秘密の画面")).toBeNull();
  });

  it("未ログインなら、本文を出さず、ログイン画面へ戻す", async () => {
    const { container } = renderLoggedOut(
      <MainLayout>
        <p>秘密の画面</p>
      </MainLayout>,
    );
    await waitFor(() => expect(routerMock.replace).toHaveBeenCalledWith("/login"));
    expect(container.textContent).not.toContain("秘密の画面");
  });

  it("バイトには管理画面のメニューを出さない", async () => {
    await renderLoggedIn(
      <MainLayout>
        <p>本文</p>
      </MainLayout>,
      { role: "worker" },
    );
    expect(await screen.findByText("本文")).toBeTruthy();
    expect(screen.getByRole("link", { name: "シフト提出" })).toBeTruthy();
    expect(screen.queryByRole("link", { name: "管理画面" })).toBeNull();
    expect(screen.getByText(/田中 太郎（バイト）/)).toBeTruthy();
  });

  it("店長・管理人には管理画面のメニューを出す", async () => {
    await renderLoggedIn(
      <MainLayout>
        <p>本文</p>
      </MainLayout>,
      { role: "manager" },
    );
    expect(await screen.findByRole("link", { name: "管理画面" })).toBeTruthy();
    expect(screen.getByText(/店長 花子（店長・管理人）/)).toBeTruthy();
  });

  it("現在のページのメニューを強調する", async () => {
    navigationState.pathname = "/schedule";
    await renderLoggedIn(
      <MainLayout>
        <p>本文</p>
      </MainLayout>,
    );
    expect((await screen.findByRole("link", { name: "シフト表" })).className).toContain("is-current");
    expect(screen.getByRole("link", { name: "トップ" }).className).not.toContain("is-current");
  });

  it("ログアウトを押すと、サーバーに通知してログイン画面へ戻る", async () => {
    const { calls } = await renderLoggedIn(
      <MainLayout>
        <p>本文</p>
      </MainLayout>,
      { routes: { "POST /auth/logout": () => noContent() } },
    );
    fireEvent.click(await screen.findByRole("button", { name: "ログアウト" }));

    await waitFor(() => expect(routerMock.replace).toHaveBeenCalledWith("/login"));
    expect(calls.some((call) => call.path === "/auth/logout")).toBe(true);
  });
});

describe("トップ画面", () => {
  it("バイトには、管理画面以外のメニューを表示する", async () => {
    await renderLoggedIn(<TopPage />, { role: "worker" });
    for (const label of ["シフト提出", "シフト変更", "シフト表", "予想収入"]) {
      expect(screen.getByRole("link", { name: label })).toBeTruthy();
    }
    expect(screen.queryByRole("link", { name: "管理画面" })).toBeNull();
  });

  it("店長・管理人には管理画面のリンクも表示する", async () => {
    await renderLoggedIn(<TopPage />, { role: "manager" });
    expect(screen.getByRole("link", { name: "管理画面" }).getAttribute("href")).toBe("/admin");
  });
});

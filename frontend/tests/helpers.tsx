// 画面テストの共通部品。

import { render, waitFor } from "@testing-library/react";
import { type ReactElement, type ReactNode } from "react";
import { afterEach, beforeEach, expect, vi } from "vitest";
import { AuthProvider, useAuth } from "@/lib/auth";
import type { Role } from "@/lib/types";
import { fail, installFakeApi, ok, type Routes } from "./fakeApi";
import { userFor } from "./fixtures";

/** テストで固定する現在時刻。2026-11-24(火) 10:00。 */
export const FIXED_NOW = new Date(2026, 10, 24, 10, 0, 0);

// テストの前後で、現在の日付だけを FIXED_NOW に固定する関数。各テストファイルの先頭で1回呼ぶ。
// なぜ Date だけ: setTimeout なども止めると、非同期の画面の待ち受け（findBy など）が進まなくなるため。
export function setupFixedNow(): void {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(FIXED_NOW);
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });
}

// ログインが確認できた（または未ログインと分かった）あとにだけ、子を表示する部品。
// children: ReactNode 表示する画面。
// 戻り値: JSX ログイン確認が終わるまで何も表示しない。
function AuthGate({ children }: { children: ReactNode }) {
  const { status, user } = useAuth();
  return status === "ready" && user ? <div data-testid="gate">{children}</div> : null;
}

// ログイン済みの状態で画面を描画する関数。
// ui: ReactElement 描画する画面。
// options.role: Role ログインする役割。
// options.routes: Routes 画面が呼ぶAPIの偽の応答。
// 戻り値: render の結果と、偽サーバーが受け取ったリクエストの記録。
export async function renderLoggedIn(
  ui: ReactElement,
  options: { role?: Role; routes?: Routes } = {},
) {
  const { role = "worker", routes = {} } = options;
  const fake = installFakeApi({ "GET /auth/me": () => ok(userFor(role)), ...routes });
  const result = render(
    <AuthProvider>
      <AuthGate>{ui}</AuthGate>
    </AuthProvider>,
  );
  await waitFor(() => expect(document.querySelector('[data-testid="gate"]')).toBeTruthy());
  return { ...result, ...fake };
}

// 未ログインの状態で、認証の仕組みだけを使う画面を描画する関数（ログイン画面など）。
// ui: ReactElement 描画する画面。
// options.routes: Routes 画面が呼ぶAPIの偽の応答。「GET /auth/me」は未ログイン(401)が既定。
// 戻り値: render の結果と、偽サーバーが受け取ったリクエストの記録。
export function renderLoggedOut(ui: ReactElement, options: { routes?: Routes } = {}) {
  const fake = installFakeApi({
    "GET /auth/me": () => fail(401, "not_logged_in", "ログインしてください"),
    ...options.routes,
  });
  const result = render(<AuthProvider>{ui}</AuthProvider>);
  return { ...result, ...fake };
}

// 月カレンダーから、指定した日のセルを探す関数。前後の月の日付は対象外。
// day: number 日（1〜31）。
// 戻り値: HTMLElement その日のセル。
export function getCalendarCell(day: number): HTMLElement {
  const cells = Array.from(document.querySelectorAll<HTMLElement>(".calendar-cell:not(.is-outside)"));
  const cell = cells.find((element) => element.querySelector(".calendar-day")?.textContent === String(day));
  if (!cell) throw new Error(`${day}日のセルが見つかりません`);
  return cell;
}

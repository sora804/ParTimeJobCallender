// @vitest-environment jsdom
// ログイン画面の補助（失敗の案内文、LINEブラウザの判定）のテスト。

import { cleanup, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "./api";
import { describeLoginError } from "./loginError";
import { useIsLineBrowser } from "./useIsLineBrowser";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("describeLoginError", () => {
  it("拒否されたときは、専用の案内を出し、サーバーの説明は使わない", () => {
    const message = describeLoginError(new ApiError(403, "login_denied", "利用できません"));
    expect(message).toContain("ログインできませんでした");
  });

  it("それ以外の失敗は、サーバーの説明を出す", () => {
    expect(describeLoginError(new ApiError(500, "unknown_error", "サーバーのエラー"))).toBe("サーバーのエラー");
  });
});

describe("useIsLineBrowser", () => {
  it("LINEのアプリ内ブラウザなら true", () => {
    vi.spyOn(navigator, "userAgent", "get").mockReturnValue("Mozilla/5.0 (iPhone) Line/14.0.0");
    expect(renderHook(() => useIsLineBrowser()).result.current).toBe(true);
  });

  it("他のブラウザなら false", () => {
    vi.spyOn(navigator, "userAgent", "get").mockReturnValue("Mozilla/5.0 (iPhone) Safari/604.1");
    expect(renderHook(() => useIsLineBrowser()).result.current).toBe(false);
  });
});

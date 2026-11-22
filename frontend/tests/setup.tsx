// 全テスト共通の準備。
// - Testing Library は globals が無いと自動で後片付けしないため、afterEach で cleanup する。
// - next/navigation と next/link は、App Router の実行環境が無いテストでは動かないため、軽いモックに差し替える。

import { cleanup } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, expect, vi } from "vitest";
import { unhandledCalls } from "./fakeApi";
import { navigationState, routerMock } from "./mocks";

vi.mock("next/navigation", async () => {
  const mocks = await import("./mocks");
  return {
    useRouter: () => mocks.routerMock,
    usePathname: () => mocks.navigationState.pathname,
  };
});

vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

beforeEach(() => {
  routerMock.push.mockClear();
  routerMock.replace.mockClear();
  navigationState.pathname = "/";
});

afterEach(() => {
  cleanup();

  // 定義していないAPIが呼ばれていたら、テストを失敗させる（想定外の呼び出しに気づくため）
  const unexpected = unhandledCalls.splice(0);
  expect(unexpected, "テストで未定義のAPIが呼ばれました").toEqual([]);
});

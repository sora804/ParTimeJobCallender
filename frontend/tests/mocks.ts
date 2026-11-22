// next/navigation のモックの共有部品。
// なぜ共有: setup で差し替えた useRouter を、各テストから参照して「どこへ遷移したか」を確認するため。

import { vi } from "vitest";

/** useRouter() が返すモック。遷移の呼び出しを記録する。 */
export const routerMock = {
  push: vi.fn(),
  replace: vi.fn(),
};

/** usePathname() が返す現在のパス。テストごとに書き換えられる。 */
export const navigationState = { pathname: "/" };

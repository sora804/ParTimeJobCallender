// @vitest-environment jsdom
// 操作の実行の部品（useApiAction）のテスト。成功・失敗それぞれで、エラー表示と実行中の状態が正しく変わるかを確認する。

import { act, renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { ApiError } from "./api";
import { useApiAction } from "./useApiAction";

describe("useApiAction", () => {
  it("成功したら true を返し、エラー表示を消す（null を渡す）", async () => {
    const reportError = vi.fn();
    const { result } = renderHook(() => useApiAction(reportError));

    let succeeded = false;
    await act(async () => {
      succeeded = await result.current.runAction(async () => undefined);
    });

    expect(succeeded).toBe(true);
    expect(reportError).toHaveBeenCalledWith(null);
    expect(result.current.isBusy).toBe(false);
  });

  it("失敗したら false を返し、エラーの説明を渡す", async () => {
    const reportError = vi.fn();
    const { result } = renderHook(() => useApiAction(reportError));

    let succeeded = true;
    await act(async () => {
      succeeded = await result.current.runAction(async () => {
        throw new ApiError(409, "user_exists", "すでに登録されています");
      });
    });

    expect(succeeded).toBe(false);
    expect(reportError).toHaveBeenCalledWith("すでに登録されています");
    expect(result.current.isBusy).toBe(false);
  });

  it("実行中は isBusy が true になる", async () => {
    const { result } = renderHook(() => useApiAction(vi.fn()));
    // 止めておいた応答・操作を終わらせる関数。中身は後で入れる。
    let finish: () => void = () => undefined;

    // ブロック: 終わらない操作を始めて、実行中の状態を確認する
    let running: Promise<boolean> = Promise.resolve(true);
    act(() => {
      running = result.current.runAction(() => new Promise<void>((resolve) => (finish = resolve)));
    });
    expect(result.current.isBusy).toBe(true);

    // ブロック: 操作を終わらせると、実行中でなくなる
    await act(async () => {
      finish();
      await running;
    });
    expect(result.current.isBusy).toBe(false);
  });
});

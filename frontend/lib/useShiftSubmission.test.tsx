// @vitest-environment jsdom
// シフト提出の部品のテスト。

import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { callsTo, fail, installFakeApi, ok, type Routes } from "@/tests/fakeApi";
import { makeShift } from "@/tests/fixtures";
import { useShiftSubmission } from "./useShiftSubmission";

const INPUT = { slot_key: "2026-11-27-lunch", start_time: "11:00", end_time: "15:00", note: "" };

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

// 偽のAPIを用意して、提出の部品を描画する関数。
// routes: Routes 偽の応答。
// 戻り値: 部品の結果、呼ばれた処理の記録、APIの呼び出し記録。
function renderSubmission(routes: Routes) {
  const { calls } = installFakeApi(routes);
  const handlers = { onConfirmed: vi.fn(), onFull: vi.fn() };
  const { result } = renderHook(() => useShiftSubmission(handlers));
  return { result, handlers, calls };
}

describe("useShiftSubmission", () => {
  it("成功したら、確定を記録して知らせる", async () => {
    const { result, handlers } = renderSubmission({ "POST /shifts": () => ok(makeShift()) });
    await act(() => result.current.submitShift(INPUT));
    expect(result.current.confirmedShift).toEqual(makeShift());
    expect(handlers.onConfirmed).toHaveBeenCalledTimes(1);
    expect(handlers.onFull).not.toHaveBeenCalled();
  });

  it("満員なら、失敗を記録して満員を知らせる。消すと失敗は無くなる", async () => {
    const { result, handlers } = renderSubmission({ "POST /shifts": () => fail(409, "slot_full", "埋まりました") });
    await act(() => result.current.submitShift(INPUT));
    expect(result.current.failure?.isFull).toBe(true);
    expect(handlers.onFull).toHaveBeenCalledTimes(1);
    expect(handlers.onConfirmed).not.toHaveBeenCalled();
    act(() => result.current.clearFailure());
    expect(result.current.failure).toBeNull();
  });

  it("満員以外の失敗では、満員を知らせない", async () => {
    const { result, handlers } = renderSubmission({ "POST /shifts": () => fail(422, "invalid_time", "時刻が逆です") });
    await act(() => result.current.submitShift(INPUT));
    expect(result.current.failure?.message).toBe("時刻が逆です");
    expect(result.current.isSubmitting).toBe(false);
    expect(handlers.onFull).not.toHaveBeenCalled();
  });

  it("送信中にもう一度呼んでも、2回は送らない", async () => {
    const { result, calls } = renderSubmission({ "POST /shifts": () => new Promise(() => undefined) });
    act(() => void result.current.submitShift(INPUT));
    await act(() => result.current.submitShift(INPUT));
    expect(callsTo(calls, "POST /shifts")).toHaveLength(1);
  });
});

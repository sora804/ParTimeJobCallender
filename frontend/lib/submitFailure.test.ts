// シフト提出の失敗の読み替えの単体テスト。

import { describe, expect, it } from "vitest";
import { ApiError } from "./api";
import { buildSubmitFailure } from "./submitFailure";

describe("buildSubmitFailure", () => {
  it("満員(slot_full)は、満員として別の空き枠を案内する", () => {
    const error = new ApiError(409, "slot_full", "埋まりました").addExtra({ alternatives: ["2026-11-25-dinner"] });
    expect(buildSubmitFailure(error)).toEqual({ message: "埋まりました", isFull: true, alternatives: ["2026-11-25-dinner"] });
  });

  it("満員でも、別の空き枠の形が正しくなければ案内しない", () => {
    const notArray = new ApiError(409, "slot_full", "埋まりました").addExtra({ alternatives: "2026-11-25-dinner" });
    const mixed = new ApiError(409, "slot_full", "埋まりました").addExtra({ alternatives: ["2026-11-25-dinner", 1] });
    expect(buildSubmitFailure(notArray).alternatives).toEqual([]);
    expect(buildSubmitFailure(mixed).alternatives).toEqual(["2026-11-25-dinner"]);
  });

  it("満員以外の ApiError は、通常の失敗としてその説明を出す", () => {
    expect(buildSubmitFailure(new ApiError(422, "invalid_time", "時刻が逆です"))).toEqual({
      message: "時刻が逆です",
      isFull: false,
      alternatives: [],
    });
  });

  it("ApiError でないエラーは、汎用の説明にする", () => {
    const failure = buildSubmitFailure(new Error("内部の詳細"));
    expect(failure.isFull).toBe(false);
    expect(failure.message).toContain("もう一度お試しください");
  });
});

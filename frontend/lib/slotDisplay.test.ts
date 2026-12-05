// 枠の表示（カレンダーのセル・枠のボタンの文言）の単体テスト。

import { describe, expect, it } from "vitest";
import { buildCalendarCellInfo, describeSlotState, indexSlotsByKey, isBusinessDaySlot, isOpenSlot } from "./slotDisplay";
import type { BlockReason, Slot } from "./types";

// テスト用の枠を作る関数。
// slotKey: string 枠のキー（"YYYY-MM-DD-lunch" の形）。
// overrides: Partial<Slot> 上書きする項目。
// 戻り値: Slot 既定は「押せる・確定0人・上限3人」の枠。
function makeSlot(slotKey: string, overrides: Partial<Slot> = {}): Slot {
  const [kind] = slotKey.split("-").slice(-1) as ["lunch" | "dinner"];
  return {
    slot_key: slotKey,
    date: slotKey.slice(0, "YYYY-MM-DD".length),
    kind,
    capacity: 3,
    confirmed_count: 0,
    blocked_reason: null,
    ...overrides,
  };
}

// 押せない理由を指定した枠を作る関数。
// reason: BlockReason 押せない理由。
// 戻り値: Slot 2026-11-25 のランチの枠。
function blockedSlot(reason: BlockReason): Slot {
  return makeSlot("2026-11-25-lunch", { blocked_reason: reason });
}

describe("isOpenSlot", () => {
  it("押せない理由が無ければ押せる", () => {
    expect(isOpenSlot(makeSlot("2026-11-25-lunch"))).toBe(true);
  });

  it("押せない理由があれば押せない", () => {
    expect(isOpenSlot(blockedSlot("full"))).toBe(false);
  });
});

describe("isBusinessDaySlot", () => {
  it("受付前・期限後・満員でも、営業日の枠として扱う", () => {
    expect(isBusinessDaySlot(makeSlot("2026-11-25-lunch"))).toBe(true);
    expect(isBusinessDaySlot(blockedSlot("before_open"))).toBe(true);
    expect(isBusinessDaySlot(blockedSlot("full"))).toBe(true);
  });

  it("日曜と営業しない日は、営業日ではない", () => {
    expect(isBusinessDaySlot(blockedSlot("sunday"))).toBe(false);
    expect(isBusinessDaySlot(blockedSlot("closed_day"))).toBe(false);
  });
});

describe("buildCalendarCellInfo", () => {
  it("押せる枠があれば押せる日にし、ランチ→ディナーの順に人数を出す", () => {
    const slotByKey = indexSlotsByKey([
      makeSlot("2026-11-25-dinner", { confirmed_count: 3, blocked_reason: "full" }),
      makeSlot("2026-11-25-lunch", { confirmed_count: 1 }),
    ]);
    expect(buildCalendarCellInfo("2026-11-25", slotByKey)).toEqual({ hasOpenSlot: true, lines: ["昼 1/3", "夜 3/3"] });
  });

  it("満員だけなら押せない日にするが、人数は出す", () => {
    const slotByKey = indexSlotsByKey([makeSlot("2026-11-25-lunch", { confirmed_count: 3, blocked_reason: "full" })]);
    expect(buildCalendarCellInfo("2026-11-25", slotByKey)).toEqual({ hasOpenSlot: false, lines: ["昼 3/3"] });
  });

  it("受付期間外・休みの枠は、人数を出さない", () => {
    const slotByKey = indexSlotsByKey([
      makeSlot("2026-11-25-lunch", { blocked_reason: "after_deadline" }),
      makeSlot("2026-11-25-dinner", { blocked_reason: "closed_day" }),
    ]);
    expect(buildCalendarCellInfo("2026-11-25", slotByKey)).toEqual({ hasOpenSlot: false, lines: [] });
  });

  it("枠の情報が無い日は、押せない日にする", () => {
    expect(buildCalendarCellInfo("2026-11-25", indexSlotsByKey([]))).toEqual({ hasOpenSlot: false, lines: [] });
  });
});

describe("describeSlotState", () => {
  it("押せる枠は空き状況を出す", () => {
    expect(describeSlotState(makeSlot("2026-11-25-lunch", { confirmed_count: 1 }))).toBe("空きあり（1/3人）");
  });

  it("押せない枠は理由を出す", () => {
    expect(describeSlotState(blockedSlot("closed_day"))).toBe("営業しない日です");
  });

  it("枠の情報が無ければ、その旨を出す", () => {
    expect(describeSlotState(undefined)).toBe("枠の情報がありません");
  });
});

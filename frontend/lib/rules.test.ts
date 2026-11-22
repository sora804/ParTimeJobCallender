// 画面表示用のルール（枠のキー、期限、表示名）のテスト。
// 押せるか・押せない理由の判定はサーバーが行うため、ここでは扱わない（backend/tests/test_rules.py で確認している）。
// 前提の曜日: 2026-12-01 は火曜。

import { describe, expect, it } from "vitest";
import {
  BLOCK_REASON_LABELS,
  buildSlotKey,
  DEFAULT_TIMES,
  getSubmissionDeadline,
  isPastSubmissionDeadline,
  SLOT_KIND_LABELS,
  splitSlotKey,
} from "./rules";

const LUNCH = "2026-12-01-lunch";
const DINNER = "2026-12-01-dinner";

describe("枠のキー", () => {
  it("作ったキーを分解すると元に戻る", () => {
    expect(buildSlotKey("2026-12-01", "dinner")).toBe(DINNER);
    expect(splitSlotKey(DINNER)).toEqual({ dateKey: "2026-12-01", slotKind: "dinner" });
  });
});

describe("提出期限（変更・キャンセルのボタンを無効にする表示用）", () => {
  it("ランチの期限は前日24時（当日0時）", () => {
    expect(getSubmissionDeadline(LUNCH)).toEqual(new Date(2026, 11, 1, 0, 0, 0));
  });

  it("ディナーの期限は当日15時", () => {
    expect(getSubmissionDeadline(DINNER)).toEqual(new Date(2026, 11, 1, 15, 0, 0));
  });

  it("期限ちょうどから期限後になる", () => {
    expect(isPastSubmissionDeadline(DINNER, new Date(2026, 11, 1, 14, 59, 59, 999))).toBe(false);
    expect(isPastSubmissionDeadline(DINNER, new Date(2026, 11, 1, 15, 0, 0))).toBe(true);
    expect(isPastSubmissionDeadline(LUNCH, new Date(2026, 10, 30, 23, 59, 59, 999))).toBe(false);
    expect(isPastSubmissionDeadline(LUNCH, new Date(2026, 11, 1, 0, 0, 0))).toBe(true);
  });
});

describe("表示名と初期値", () => {
  it("枠の種類の表示名", () => {
    expect(SLOT_KIND_LABELS).toEqual({ lunch: "ランチ", dinner: "ディナー" });
  });

  it("時間入力の初期値は、終了が開始より後", () => {
    for (const times of Object.values(DEFAULT_TIMES)) {
      expect(times.end > times.start).toBe(true);
    }
  });

  it("押せない理由は、5種類すべてに表示文言がある", () => {
    expect(Object.keys(BLOCK_REASON_LABELS).sort()).toEqual(
      ["after_deadline", "before_open", "closed_day", "full", "sunday"].sort(),
    );
  });
});

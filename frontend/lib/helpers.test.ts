// 小さな共通関数（並べ替え・メニュー・Googleカレンダー・予想収入・表示の書式）の単体テスト。

import { describe, expect, it } from "vitest";
import { makeShift } from "@/tests/fixtures";
import { formatDateTimeLabel, formatDateWithWeekday, formatMonthDay, formatSlotLabel } from "./format";
import { buildGoogleCalendarUrl, formatCalendarDateTime } from "./googleCalendar";
import { calculateExpectedIncome } from "./income";
import { listVisibleNavItems } from "./navigation";
import { sortShiftsBySlot } from "./shifts";

describe("sortShiftsBySlot", () => {
  it("枠のキーの順（日付順）に並べ、元の一覧は変えない", () => {
    const later = makeShift({ id: 1, slot_key: "2026-11-27-lunch" });
    const earlier = makeShift({ id: 2, slot_key: "2026-11-25-dinner" });
    const original = [later, earlier];
    expect(sortShiftsBySlot(original).map((shift) => shift.id)).toEqual([2, 1]);
    expect(original.map((shift) => shift.id)).toEqual([1, 2]);
  });

  it("空の一覧は空のまま", () => {
    expect(sortShiftsBySlot([])).toEqual([]);
  });
});

describe("listVisibleNavItems", () => {
  it("店長・管理人には管理画面を見せる", () => {
    expect(listVisibleNavItems("manager").map((item) => item.href)).toContain("/admin");
  });

  it("バイトには管理画面を見せない", () => {
    const hrefs = listVisibleNavItems("worker").map((item) => item.href);
    expect(hrefs).not.toContain("/admin");
    expect(hrefs).toContain("/submit");
  });
});

describe("googleCalendar", () => {
  it("日付キーと時刻を、Googleカレンダーの日時の形式にする", () => {
    expect(formatCalendarDateTime("2026-11-25", "09:30")).toBe("20261125T093000");
  });

  it("シフトから、予定作成画面のURLを作る", () => {
    const url = new URL(buildGoogleCalendarUrl(makeShift({ slot_key: "2026-11-25-dinner", start_time: "17:00", end_time: "22:00", note: "よろしく" })));
    expect(url.origin + url.pathname).toBe("https://calendar.google.com/calendar/render");
    expect(url.searchParams.get("dates")).toBe("20261125T170000/20261125T220000");
    expect(url.searchParams.get("ctz")).toBe("Asia/Tokyo");
    expect(url.searchParams.get("text")).toBe("バイト（11/25(水) ディナー）");
    expect(url.searchParams.get("details")).toBe("よろしく");
  });
});

describe("calculateExpectedIncome", () => {
  it("合計時間 × 時給を、1円未満を四捨五入して返す", () => {
    expect(calculateExpectedIncome(8.5, 1300)).toBe(11050);
    expect(calculateExpectedIncome(1.25, 1001)).toBe(1251);
  });

  it("時間か時給が0なら0円", () => {
    expect(calculateExpectedIncome(0, 1300)).toBe(0);
    expect(calculateExpectedIncome(8, 0)).toBe(0);
  });
});

describe("format", () => {
  it("月日・曜日つき・月日と時刻の表記にする", () => {
    const date = new Date(2026, 11, 1, 9, 5);
    expect(formatMonthDay(date)).toBe("12/1");
    expect(formatDateWithWeekday(date)).toBe("12/1(火)");
    expect(formatDateTimeLabel(date)).toBe("12/1 09:05");
  });

  it("枠のキーを、日付と枠の名前の表記にする", () => {
    expect(formatSlotLabel("2026-12-01-lunch")).toBe("12/1(火) ランチ");
  });
});

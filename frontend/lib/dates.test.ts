// 日付関数の単体テスト。
// 前提の曜日: 2026-11-22 は日曜、2026-12-01 は火曜。

import { describe, expect, it } from "vitest";
import {
  addDays,
  calculateWorkHours,
  formatDateKey,
  formatMonthKey,
  getMonthGridDates,
  getWeekDatesMondayToSaturday,
  getWeekdayLabel,
  isSunday,
  listDateKeysFrom,
  listVisibleMonthKeys,
  padTwoDigits,
  parseDateKey,
} from "./dates";

describe("formatDateKey / parseDateKey", () => {
  it("1桁の月日を0埋めする", () => {
    expect(formatDateKey(new Date(2026, 0, 5))).toBe("2026-01-05");
  });

  it("変換して戻すと同じ日の0時になる", () => {
    const parsed = parseDateKey("2026-12-01");
    expect(parsed).toEqual(new Date(2026, 11, 1, 0, 0, 0));
    expect(formatDateKey(parsed)).toBe("2026-12-01");
  });
});

describe("addDays", () => {
  it("月をまたいで加算できる", () => {
    expect(formatDateKey(addDays(new Date(2026, 10, 30), 1))).toBe("2026-12-01");
  });

  it("負の数で過去にずらせる", () => {
    expect(formatDateKey(addDays(new Date(2026, 11, 1), -1))).toBe("2026-11-30");
  });

  it("元のDateを書き換えない", () => {
    const original = new Date(2026, 10, 30);
    addDays(original, 5);
    expect(formatDateKey(original)).toBe("2026-11-30");
  });
});

describe("曜日", () => {
  it("曜日を日本語1文字で返す", () => {
    expect(getWeekdayLabel(new Date(2026, 11, 1))).toBe("火");
  });

  it("日曜だけtrueを返す", () => {
    expect(isSunday(new Date(2026, 10, 22))).toBe(true);
    expect(isSunday(new Date(2026, 10, 23))).toBe(false);
  });
});

describe("getMonthGridDates", () => {
  it("日曜始まりで、月を含む週を7の倍数個並べる（2026年11月は1日が日曜）", () => {
    const dates = getMonthGridDates(new Date(2026, 10, 15));
    expect(dates).toHaveLength(35);
    expect(formatDateKey(dates[0])).toBe("2026-11-01");
    expect(formatDateKey(dates[34])).toBe("2026-12-05");
  });

  it("前後の月の日付で週を埋める（2026年12月）", () => {
    const dates = getMonthGridDates(new Date(2026, 11, 1));
    expect(formatDateKey(dates[0])).toBe("2026-11-29");
    expect(formatDateKey(dates[dates.length - 1])).toBe("2027-01-02");
    expect(dates.length % 7).toBe(0);
  });
});

describe("getWeekDatesMondayToSaturday", () => {
  it("週の途中の日から、月曜〜土曜の6日を返す", () => {
    const dates = getWeekDatesMondayToSaturday(new Date(2026, 11, 2));
    expect(dates.map(formatDateKey)).toEqual([
      "2026-11-30",
      "2026-12-01",
      "2026-12-02",
      "2026-12-03",
      "2026-12-04",
      "2026-12-05",
    ]);
  });

  it("日曜は直前の月曜の週として扱う", () => {
    const dates = getWeekDatesMondayToSaturday(new Date(2026, 10, 22));
    expect(formatDateKey(dates[0])).toBe("2026-11-16");
    expect(formatDateKey(dates[5])).toBe("2026-11-21");
  });
});

describe("calculateWorkHours", () => {
  it("勤務時間を時間単位で返す", () => {
    expect(calculateWorkHours("11:00", "15:00")).toBe(4);
    expect(calculateWorkHours("17:00", "21:30")).toBe(4.5);
  });

  it("終了が開始以前なら0を返す", () => {
    expect(calculateWorkHours("15:00", "11:00")).toBe(0);
    expect(calculateWorkHours("11:00", "11:00")).toBe(0);
  });
});

describe("formatMonthKey / padTwoDigits", () => {
  it("月を0埋めした月キーにする", () => {
    expect(formatMonthKey(new Date(2026, 0, 5))).toBe("2026-01");
    expect(formatMonthKey(new Date(2026, 11, 31))).toBe("2026-12");
  });

  it("1桁は0埋めし、2桁はそのまま", () => {
    expect(padTwoDigits(5)).toBe("05");
    expect(padTwoDigits(12)).toBe("12");
  });
});

describe("listVisibleMonthKeys", () => {
  it("前後の月の日付が見える月は、その月も含める", () => {
    expect(listVisibleMonthKeys(new Date(2026, 11, 1))).toEqual(["2026-11", "2026-12", "2027-01"]);
  });

  it("1か月だけで収まるなら、その月だけを返す", () => {
    expect(listVisibleMonthKeys(new Date(2026, 1, 1))).toEqual(["2026-02"]);
  });
});

describe("listDateKeysFrom", () => {
  it("指定した日から、月をまたいで日数分の日付キーを並べる", () => {
    expect(listDateKeysFrom(new Date(2026, 10, 29), 3)).toEqual(["2026-11-29", "2026-11-30", "2026-12-01"]);
  });

  it("0日分なら空", () => {
    expect(listDateKeysFrom(new Date(2026, 10, 29), 0)).toEqual([]);
  });
});

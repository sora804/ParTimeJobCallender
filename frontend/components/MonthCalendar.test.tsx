// @vitest-environment jsdom
// 月カレンダーの表示・操作のテスト。

import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { getCalendarCell } from "@/tests/helpers";
import type { CalendarCellInfo } from "@/lib/slotDisplay";
import { MonthCalendar } from "./MonthCalendar";

const NOVEMBER_2026 = new Date(2026, 10, 15);

// テスト用にカレンダーを描画する関数。
// overrides: 上書きしたいprops。
// 戻り値: コールバックのモックと render の結果。
function renderCalendar(overrides: { selectedDateKey?: string | null; getCellInfo?: (dateKey: string) => CalendarCellInfo } = {}) {
  const onSelectDate = vi.fn();
  const onChangeMonth = vi.fn();
  const result = render(
    <MonthCalendar
      monthDate={NOVEMBER_2026}
      selectedDateKey={overrides.selectedDateKey ?? null}
      getCellInfo={overrides.getCellInfo ?? (() => ({ hasOpenSlot: true, lines: [] }))}
      onSelectDate={onSelectDate}
      onChangeMonth={onChangeMonth}
    />,
  );
  return { onSelectDate, onChangeMonth, ...result };
}

describe("MonthCalendar", () => {
  it("年月と曜日の見出しを表示する", () => {
    renderCalendar();
    expect(screen.getByText("2026年11月")).toBeTruthy();
    for (const weekday of ["日", "月", "火", "水", "木", "金", "土"]) {
      expect(screen.getAllByText(weekday).length).toBeGreaterThan(0);
    }
  });

  it("2026年11月は35個の日付セルを表示する", () => {
    renderCalendar();
    expect(document.querySelectorAll(".calendar-cell")).toHaveLength(35);
  });

  it("日付を押すと、その日付キーで onSelectDate を呼ぶ", () => {
    const { onSelectDate } = renderCalendar();
    fireEvent.click(getCalendarCell(25));
    expect(onSelectDate).toHaveBeenCalledWith("2026-11-25");
  });

  it("押せない日（hasOpenSlot=false）はグレー表示だが、選択自体はできる", () => {
    const { onSelectDate } = renderCalendar({
      getCellInfo: (dateKey) => ({ hasOpenSlot: dateKey !== "2026-11-29", lines: [] }),
    });
    const sunday = getCalendarCell(29);
    expect(sunday.className).toContain("is-disabled");
    expect(getCalendarCell(25).className).toContain("is-open");

    fireEvent.click(sunday);
    expect(onSelectDate).toHaveBeenCalledWith("2026-11-29");
  });

  it("セルに行の文字列を表示する", () => {
    renderCalendar({ getCellInfo: () => ({ hasOpenSlot: true, lines: ["昼 1/3"] }) });
    expect(getCalendarCell(25).textContent).toContain("昼 1/3");
  });

  it("選択中の日付に is-selected を付ける", () => {
    renderCalendar({ selectedDateKey: "2026-11-25" });
    expect(getCalendarCell(25).className).toContain("is-selected");
    expect(getCalendarCell(26).className).not.toContain("is-selected");
  });

  it("前後の月の日付は is-outside で薄く表示する", () => {
    renderCalendar();
    // 2026年11月のグリッドは12/1〜12/5で終わる
    const outsideCells = document.querySelectorAll(".calendar-cell.is-outside");
    expect(outsideCells).toHaveLength(5);
  });

  it("前の月・次の月ボタンで onChangeMonth を -1 / 1 で呼ぶ", () => {
    const { onChangeMonth } = renderCalendar();
    fireEvent.click(screen.getByRole("button", { name: "前の月" }));
    fireEvent.click(screen.getByRole("button", { name: "次の月" }));
    expect(onChangeMonth).toHaveBeenNthCalledWith(1, -1);
    expect(onChangeMonth).toHaveBeenNthCalledWith(2, 1);
  });
});

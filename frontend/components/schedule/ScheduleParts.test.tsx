// @vitest-environment jsdom
// シフト表画面の部品（1日分の名簿、カレンダー追加リンク）のテスト。

import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { makeShift } from "@/tests/fixtures";
import { CalendarLinkList } from "./CalendarLinkList";
import { DayRosterCard } from "./DayRosterCard";

afterEach(cleanup);

describe("DayRosterCard", () => {
  it("枠ごとの名前と時間を出し、いない枠は「なし」", () => {
    render(<DayRosterCard scheduleDay={{ date: "2026-11-27", lunch: [makeShift()], dinner: [] }} />);
    expect(screen.getByText("11/27(金)")).toBeTruthy();
    expect(screen.getByText("田中 太郎", { exact: false }).textContent).toContain("11:00〜15:00");
    expect(screen.getByText("なし")).toBeTruthy();
  });
});

describe("CalendarLinkList", () => {
  it("シフトごとにGoogleカレンダーへのリンクを出す", () => {
    render(<CalendarLinkList shifts={[makeShift()]} />);
    const link = screen.getByRole("link", { name: "Googleカレンダーに追加" }) as HTMLAnchorElement;
    expect(link.href).toContain("calendar.google.com");
  });

  it("シフトが無ければ、その旨を出す", () => {
    render(<CalendarLinkList shifts={[]} />);
    expect(screen.getByText("確定済みのシフトはありません。")).toBeTruthy();
    expect(screen.queryByRole("link")).toBeNull();
  });
});

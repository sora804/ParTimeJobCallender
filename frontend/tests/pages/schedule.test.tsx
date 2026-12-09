// @vitest-environment jsdom
// シフト表画面と予想収入画面のテスト。名簿と収入の元データはサーバー(偽)から取得する。
// 前提: 時刻固定 2026-11-24(火)。週は 11/23(月)〜11/28(土)。

import { fireEvent, screen, waitFor } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import IncomePage from "@/app/(main)/income/page";
import SchedulePage from "@/app/(main)/schedule/page";
import { addDays, formatDateKey, getWeekDatesMondayToSaturday, parseDateKey } from "@/lib/dates";
import type { ScheduleDay, Shift } from "@/lib/types";
import { callsTo, fail, ok, type Routes } from "../fakeApi";
import { makeShift } from "../fixtures";
import { renderLoggedIn, setupFixedNow } from "../helpers";

setupFixedNow();

// 指定した週の月曜〜土曜の、シフト表の応答を作る関数。
// weekDate: string その週の任意の日 "YYYY-MM-DD"。
// shifts: Shift[] 載せるシフト（枠のキーの日付と種類で、該当の日・枠に入る）。
// 戻り値: ScheduleDay[] 6日分。
function buildSchedule(weekDate: string, shifts: Shift[]): ScheduleDay[] {
  return getWeekDatesMondayToSaturday(parseDateKey(weekDate)).map((date) => {
    const dateKey = formatDateKey(date);
    return {
      date: dateKey,
      lunch: shifts.filter((shift) => shift.slot_key === `${dateKey}-lunch`),
      dinner: shifts.filter((shift) => shift.slot_key === `${dateKey}-dinner`),
    };
  });
}

const OTHER_SHIFT = makeShift({
  id: 2,
  user_email: "sato.jiro@gmail.com",
  user_name: "佐藤 次郎",
  slot_key: "2026-11-25-dinner",
  start_time: "17:00",
  end_time: "22:00",
});
const MY_SHIFT = makeShift({ id: 1, slot_key: "2026-11-27-lunch" });

// シフト表の画面で使う偽のルートを作る関数。
// 戻り値: Routes 週のシフト表と、自分のシフトの応答。
function buildScheduleRoutes(): Routes {
  return {
    "GET /schedule": (request) => ok(buildSchedule(request.query.get("week") ?? "2026-11-24", [MY_SHIFT, OTHER_SHIFT])),
    "GET /shifts/me": () => ok([MY_SHIFT]),
  };
}

describe("シフト表画面", () => {
  it("今週の月曜〜土曜の6日を、サーバーから取得して表示し、日曜は表示しない", async () => {
    const { calls } = await renderLoggedIn(<SchedulePage />, { routes: buildScheduleRoutes() });

    expect(await screen.findByText("11/23 〜 11/28")).toBeTruthy();
    for (const label of ["11/23(月)", "11/24(火)", "11/25(水)", "11/26(木)", "11/27(金)", "11/28(土)"]) {
      expect(screen.getByText(label)).toBeTruthy();
    }
    expect(screen.queryByText(/\(日\)/)).toBeNull();
    expect(callsTo(calls, "GET /schedule")[0].query.get("week")).toBe("2026-11-24");
  });

  it("取得するまでは、週の見出しを「読み込み中」にする", async () => {
    // 止めておいた応答・操作を終わらせる関数。中身は後で入れる。
    let release: () => void = () => undefined;
    await renderLoggedIn(<SchedulePage />, {
      routes: {
        ...buildScheduleRoutes(),
        "GET /schedule": () =>
          new Promise((resolve) => {
            release = () => resolve(ok(buildSchedule("2026-11-24", [])));
          }),
      },
    });
    expect(screen.getByText("読み込み中…")).toBeTruthy();
    release();
    expect(await screen.findByText("11/23 〜 11/28")).toBeTruthy();
  });

  it("枠ごとに、名簿と時間を表示する。誰もいない枠は「なし」", async () => {
    await renderLoggedIn(<SchedulePage />, { routes: buildScheduleRoutes() });
    await screen.findByText("11/23 〜 11/28");

    // 名前と時間は別々のテキストノードになるため、行ごとの textContent で比べる
    const rows = Array.from(document.querySelectorAll("td div")).map((row) => row.textContent);
    expect(rows).toContain("田中 太郎　11:00〜15:00");
    expect(rows).toContain("佐藤 次郎　17:00〜22:00");
    expect(screen.getAllByText("なし").length).toBe(12 - 2);
  });

  it("取得に失敗したら、エラーを出す", async () => {
    await renderLoggedIn(<SchedulePage />, {
      routes: { ...buildScheduleRoutes(), "GET /schedule": () => fail(500, "unknown_error", "サーバーでエラーが起きました") },
    });
    expect(await screen.findByText("サーバーでエラーが起きました")).toBeTruthy();
  });

  it("次の週・前の週ボタンで、その週をサーバーから取得し直す", async () => {
    const { calls } = await renderLoggedIn(<SchedulePage />, { routes: buildScheduleRoutes() });
    await screen.findByText("11/23 〜 11/28");

    fireEvent.click(screen.getByRole("button", { name: "次の週" }));
    expect(await screen.findByText("11/30 〜 12/5")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "前の週" }));
    fireEvent.click(screen.getByRole("button", { name: "前の週" }));
    expect(await screen.findByText("11/16 〜 11/21")).toBeTruthy();

    const weeks = callsTo(calls, "GET /schedule").map((call) => call.query.get("week"));
    expect(weeks).toEqual(["2026-11-24", formatDateKey(addDays(new Date(2026, 10, 24), 7)), "2026-11-24", "2026-11-17"]);
  });

  it("自分のシフトに、Googleカレンダーへの追加リンクを出す", async () => {
    await renderLoggedIn(<SchedulePage />, { routes: buildScheduleRoutes() });
    const link = await screen.findByRole("link", { name: "Googleカレンダーに追加" });
    const url = new URL(link.getAttribute("href")!);

    expect(url.origin + url.pathname).toBe("https://calendar.google.com/calendar/render");
    expect(url.searchParams.get("action")).toBe("TEMPLATE");
    expect(url.searchParams.get("text")).toBe("バイト（11/27(金) ランチ）");
    expect(url.searchParams.get("dates")).toBe("20261127T110000/20261127T150000");
    expect(url.searchParams.get("ctz")).toBe("Asia/Tokyo");
    // 別タブで開き、開いた先から元の画面を操作されないようにする
    expect(link.getAttribute("target")).toBe("_blank");
    expect(link.getAttribute("rel")).toContain("noopener");
  });

  it("自分のシフトが無ければ、リンクを出さず、その旨を出す", async () => {
    await renderLoggedIn(<SchedulePage />, { routes: { ...buildScheduleRoutes(), "GET /shifts/me": () => ok([]) } });
    expect(await screen.findByText("確定済みのシフトはありません。")).toBeTruthy();
    expect(screen.queryByRole("link", { name: "Googleカレンダーに追加" })).toBeNull();
  });
});

describe("予想収入画面", () => {
  const incomeRoute: Routes = { "GET /income": () => ok({ shift_count: 2, total_hours: 8.5 }) };

  it("件数と合計時間をサーバーから取得し、時給の初期値(1300円)で金額にする", async () => {
    await renderLoggedIn(<IncomePage />, { routes: incomeRoute });

    expect(await screen.findByText("確定シフト: 2件")).toBeTruthy();
    expect(screen.getByText("合計時間: 8.5時間")).toBeTruthy();
    expect((screen.getByLabelText("時給（円）") as HTMLInputElement).value).toBe("1300");
    expect(screen.getByText("予想収入: 11,050円")).toBeTruthy();
  });

  it("時給を変えると、予想収入が再計算される（サーバーには送らない）", async () => {
    const { calls } = await renderLoggedIn(<IncomePage />, { routes: incomeRoute });
    await screen.findByText("確定シフト: 2件");

    fireEvent.change(screen.getByLabelText("時給（円）"), { target: { value: "1500" } });

    expect(screen.getByText("予想収入: 12,750円")).toBeTruthy();
    expect(callsTo(calls, "GET /income")).toHaveLength(1);
  });

  it("シフトが無ければ0円", async () => {
    await renderLoggedIn(<IncomePage />, {
      routes: { "GET /income": () => ok({ shift_count: 0, total_hours: 0 }) },
    });
    expect(await screen.findByText("予想収入: 0円")).toBeTruthy();
  });

  it("取得するまでは「読み込み中」を出す", async () => {
    // 止めておいた応答・操作を終わらせる関数。中身は後で入れる。
    let release: () => void = () => undefined;
    await renderLoggedIn(<IncomePage />, {
      routes: {
        "GET /income": () =>
          new Promise((resolve) => {
            release = () => resolve(ok({ shift_count: 1, total_hours: 4 }));
          }),
      },
    });
    expect(screen.getByText("読み込み中…")).toBeTruthy();
    release();
    await waitFor(() => expect(screen.queryByText("読み込み中…")).toBeNull());
  });

  it("取得に失敗したら、エラーを出し、金額は出さない", async () => {
    await renderLoggedIn(<IncomePage />, {
      routes: { "GET /income": () => fail(500, "unknown_error", "サーバーでエラーが起きました") },
    });
    expect(await screen.findByText("サーバーでエラーが起きました")).toBeTruthy();
    expect(screen.queryByText(/予想収入:/)).toBeNull();
  });
});

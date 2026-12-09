// @vitest-environment jsdom
// シフト変更画面のテスト。自分の確定済みシフトを、サーバー(偽)から取得して表示し、変更・キャンセルを送る。
// 前提（時刻固定 2026-11-24 火 10:00）: シフトは 11/27(金) ランチ 11:00〜15:00、期限は 11/27 0:00。

import { fireEvent, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import ChangePage from "@/app/(main)/change/page";
import { callsTo, fail, noContent, ok, type Routes } from "../fakeApi";
import { makeShift } from "../fixtures";
import { renderLoggedIn, setupFixedNow } from "../helpers";
import type { Shift } from "@/lib/types";

setupFixedNow();

// 自分のシフトの一覧を返す偽のルートを作る関数。後から中身を差し替えられる。
// shifts: Shift[] 返すシフト。
// 戻り値: { routes: Routes; store: { shifts: Shift[] } } ルートと、差し替え用の入れ物。
function buildMyShiftsRoutes(shifts: Shift[]) {
  const store = { shifts };
  const routes: Routes = { "GET /shifts/me": () => ok(store.shifts) };
  return { routes, store };
}

describe("シフト変更画面の表示", () => {
  it("自分の確定済みシフトを、期限つきで表示する", async () => {
    const { routes } = buildMyShiftsRoutes([makeShift({ id: 1, note: "メモ" })]);
    await renderLoggedIn(<ChangePage />, { routes });

    expect(await screen.findByText("11/27(金) ランチ")).toBeTruthy();
    expect(screen.getByText("11:00〜15:00", { exact: false })).toBeTruthy();
    expect(screen.getByText("備考: メモ", { exact: false })).toBeTruthy();
    expect(screen.getByText("期限 11/27 00:00")).toBeTruthy();
  });

  it("取得するまでは「読み込み中」を出す", async () => {
    // 止めておいた応答・操作を終わらせる関数。中身は後で入れる。
    let release: () => void = () => undefined;
    await renderLoggedIn(<ChangePage />, {
      routes: {
        "GET /shifts/me": () =>
          new Promise((resolve) => {
            release = () => resolve(ok([]));
          }),
      },
    });
    expect(screen.getByText("読み込み中…")).toBeTruthy();
    release();
    expect(await screen.findByText("確定済みのシフトはありません。")).toBeTruthy();
  });

  it("シフトが無いときは、その旨を出す", async () => {
    const { routes } = buildMyShiftsRoutes([]);
    await renderLoggedIn(<ChangePage />, { routes });
    expect(await screen.findByText("確定済みのシフトはありません。")).toBeTruthy();
  });

  it("枠の順（日付順）に並べる", async () => {
    const { routes } = buildMyShiftsRoutes([
      makeShift({ id: 2, slot_key: "2026-11-28-lunch" }),
      makeShift({ id: 1, slot_key: "2026-11-26-dinner" }),
    ]);
    await renderLoggedIn(<ChangePage />, { routes });
    await screen.findByText("11/26(木) ディナー");
    const labels = screen.getAllByText(/^11\/\d+\(.\) (ランチ|ディナー)$/).map((element) => element.textContent);
    expect(labels).toEqual(["11/26(木) ディナー", "11/28(土) ランチ"]);
  });

  it("取得に失敗したら、エラーを出す", async () => {
    await renderLoggedIn(<ChangePage />, {
      routes: { "GET /shifts/me": () => fail(500, "unknown_error", "サーバーでエラーが起きました") },
    });
    expect(await screen.findByText("サーバーでエラーが起きました")).toBeTruthy();
  });

  it("期限前はボタンが有効", async () => {
    const { routes } = buildMyShiftsRoutes([makeShift()]);
    await renderLoggedIn(<ChangePage />, { routes });
    expect(((await screen.findByRole("button", { name: "シフト変更" })) as HTMLButtonElement).disabled).toBe(false);
    expect((screen.getByRole("button", { name: "キャンセル" }) as HTMLButtonElement).disabled).toBe(false);
  });

  it("提出期限を過ぎていると、バッジが「期限後」になりボタンが無効になる", async () => {
    // 期限(11/27 0:00)を過ぎた時刻にしてから、画面を開く
    vi.setSystemTime(new Date(2026, 10, 27, 0, 0, 1));
    const { routes } = buildMyShiftsRoutes([makeShift()]);
    await renderLoggedIn(<ChangePage />, { routes });

    expect(await screen.findByText("期限後")).toBeTruthy();
    expect((screen.getByRole("button", { name: "シフト変更" }) as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByRole("button", { name: "キャンセル" }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("期限の直前なら、ボタンはまだ有効", async () => {
    vi.setSystemTime(new Date(2026, 10, 26, 23, 59, 59));
    const { routes } = buildMyShiftsRoutes([makeShift()]);
    await renderLoggedIn(<ChangePage />, { routes });

    expect(await screen.findByText("期限 11/27 00:00")).toBeTruthy();
    expect((screen.getByRole("button", { name: "シフト変更" }) as HTMLButtonElement).disabled).toBe(false);
  });
});

describe("時間の変更", () => {
  it("時間と備考を送り、保存したら編集欄を閉じて、一覧を取得し直す", async () => {
    const { routes, store } = buildMyShiftsRoutes([makeShift({ id: 7 })]);
    const { calls } = await renderLoggedIn(<ChangePage />, {
      routes: {
        ...routes,
        "PATCH /shifts/7": (request) => {
          const body = request.body as { start_time: string; end_time: string; note: string };
          store.shifts = [makeShift({ id: 7, ...body })];
          return ok(store.shifts[0]);
        },
      },
    });
    fireEvent.click(await screen.findByRole("button", { name: "シフト変更" }));
    expect((screen.getByLabelText("開始") as HTMLInputElement).value).toBe("11:00");

    fireEvent.change(screen.getByLabelText("終了"), { target: { value: "14:00" } });
    fireEvent.change(screen.getByLabelText("備考"), { target: { value: "早退" } });
    fireEvent.click(screen.getByRole("button", { name: "保存" }));

    expect(await screen.findByText("11:00〜14:00", { exact: false })).toBeTruthy();
    expect(callsTo(calls, "PATCH /shifts/7")[0].body).toEqual({ start_time: "11:00", end_time: "14:00", note: "早退" });
    expect(screen.queryByRole("button", { name: "保存" })).toBeNull();
    expect(callsTo(calls, "GET /shifts/me").length).toBeGreaterThanOrEqual(2);
  });

  it("サーバーが拒否したら、説明を出して編集欄を開いたままにする", async () => {
    const { routes } = buildMyShiftsRoutes([makeShift({ id: 7 })]);
    await renderLoggedIn(<ChangePage />, {
      routes: {
        ...routes,
        "PATCH /shifts/7": () => fail(422, "invalid_time", "終了時刻は開始時刻より後にしてください"),
      },
    });
    fireEvent.click(await screen.findByRole("button", { name: "シフト変更" }));
    fireEvent.change(screen.getByLabelText("終了"), { target: { value: "09:00" } });
    fireEvent.click(screen.getByRole("button", { name: "保存" }));

    expect(await screen.findByText("終了時刻は開始時刻より後にしてください")).toBeTruthy();
    expect(screen.getByRole("button", { name: "保存" })).toBeTruthy();
  });

  it("サーバー側で期限後と判断されたら、その説明を出す（画面のボタンが有効でも、サーバーが最終判断）", async () => {
    const { routes } = buildMyShiftsRoutes([makeShift({ id: 7 })]);
    await renderLoggedIn(<ChangePage />, {
      routes: {
        ...routes,
        "PATCH /shifts/7": () => fail(409, "deadline_passed", "提出期限を過ぎているため変更できません"),
      },
    });
    fireEvent.click(await screen.findByRole("button", { name: "シフト変更" }));
    fireEvent.click(screen.getByRole("button", { name: "保存" }));

    expect(await screen.findByText("提出期限を過ぎているため変更できません")).toBeTruthy();
  });

  it("「やめる」で、送らずに編集欄を閉じる", async () => {
    const { routes } = buildMyShiftsRoutes([makeShift({ id: 7 })]);
    const { calls } = await renderLoggedIn(<ChangePage />, { routes });
    fireEvent.click(await screen.findByRole("button", { name: "シフト変更" }));
    fireEvent.change(screen.getByLabelText("終了"), { target: { value: "14:00" } });

    fireEvent.click(screen.getByRole("button", { name: "やめる" }));

    expect(screen.getByText("11:00〜15:00", { exact: false })).toBeTruthy();
    expect(callsTo(calls, "PATCH /shifts/7")).toHaveLength(0);
  });
});

describe("キャンセル", () => {
  it("確認でOKするとサーバーに送り、一覧を取得し直して、シフトが無くなる", async () => {
    vi.spyOn(window, "confirm").mockReturnValue(true);
    const { routes, store } = buildMyShiftsRoutes([makeShift({ id: 7 })]);
    const { calls } = await renderLoggedIn(<ChangePage />, {
      routes: {
        ...routes,
        "DELETE /shifts/7": () => {
          store.shifts = [];
          return noContent();
        },
      },
    });

    fireEvent.click(await screen.findByRole("button", { name: "キャンセル" }));

    expect(await screen.findByText("確定済みのシフトはありません。")).toBeTruthy();
    expect(callsTo(calls, "DELETE /shifts/7")).toHaveLength(1);
  });

  it("確認でやめると、送らず、シフトは残る", async () => {
    vi.spyOn(window, "confirm").mockReturnValue(false);
    const { routes } = buildMyShiftsRoutes([makeShift({ id: 7 })]);
    const { calls } = await renderLoggedIn(<ChangePage />, { routes });

    fireEvent.click(await screen.findByRole("button", { name: "キャンセル" }));

    expect(screen.getByText("11/27(金) ランチ")).toBeTruthy();
    expect(callsTo(calls, "DELETE /shifts/7")).toHaveLength(0);
  });

  it("サーバーが拒否したら、説明を出して、シフトは残る", async () => {
    vi.spyOn(window, "confirm").mockReturnValue(true);
    const { routes } = buildMyShiftsRoutes([makeShift({ id: 7 })]);
    await renderLoggedIn(<ChangePage />, {
      routes: {
        ...routes,
        "DELETE /shifts/7": () => fail(409, "deadline_passed", "提出期限を過ぎているため変更できません"),
      },
    });

    fireEvent.click(await screen.findByRole("button", { name: "キャンセル" }));

    expect(await screen.findByText("提出期限を過ぎているため変更できません")).toBeTruthy();
    expect(screen.getByText("11/27(金) ランチ")).toBeTruthy();
  });
});

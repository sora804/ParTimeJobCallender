// @vitest-environment jsdom
// シフト提出画面のテスト。サーバー(偽)が返す枠の一覧を表示し、日付→枠→入力→提出の流れと、失敗の表示を確認する。
// 前提（時刻固定 2026-11-24 火 10:00）: 11/24 昼は期限後、11/25 昼は1/3、11/26 夜は3/3で満員、11/27 は営業しない日、11/29 は日曜。

import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import SubmitPage from "@/app/(main)/submit/page";
import type { Slot } from "@/lib/types";
import { callsTo, fail, ok, type Routes, addExtra } from "../fakeApi";
import { makeMonthSlots, makeShift } from "../fixtures";
import { getCalendarCell, renderLoggedIn, setupFixedNow } from "../helpers";

setupFixedNow();

// 11月・12月の枠の既定の状態（サーバーが返す想定）。
const SLOT_OVERRIDES: Record<string, Partial<Slot>> = {
  "2026-11-24-lunch": { blocked_reason: "after_deadline" },
  "2026-11-25-lunch": { confirmed_count: 1 },
  "2026-11-26-dinner": { confirmed_count: 3, blocked_reason: "full" },
  "2026-11-27-lunch": { blocked_reason: "closed_day" },
  "2026-11-27-dinner": { blocked_reason: "closed_day" },
  "2026-12-02-lunch": { blocked_reason: "before_open" },
};

// 枠の一覧を返す偽のルートを作る関数。
// overrides: 枠のキー → 上書きする状態。
// 戻り値: Routes GET /slots の応答。
function buildSlotsRoutes(overrides: Record<string, Partial<Slot>> = SLOT_OVERRIDES): Routes {
  return { "GET /slots": (request) => ok(makeMonthSlots(request.query.get("month") ?? "2026-11", overrides)) };
}

// 日付を押してポップアップを開き、枠のボタンを返す関数。
// day: number 11月の日。
// slotName: "ランチ" | "ディナー" 枠の名前。
// 戻り値: HTMLButtonElement 枠のボタン。
function openSlot(day: number, slotName: "ランチ" | "ディナー"): HTMLButtonElement {
  fireEvent.click(getCalendarCell(day));
  return screen.getByRole("button", { name: new RegExp(`^${slotName}`) }) as HTMLButtonElement;
}

// 表示中の月ではない（前後の月の）日のセルを探す関数。
// day: number 日（1〜31）。
// 戻り値: HTMLElement その日のセル。
function getOutsideCell(day: number): HTMLElement {
  const cells = Array.from(document.querySelectorAll<HTMLElement>(".calendar-cell.is-outside"));
  const cell = cells.find((element) => element.querySelector(".calendar-day")?.textContent === String(day));
  if (!cell) throw new Error(`前後の月の${day}日のセルが見つかりません`);
  return cell;
}

// 画面を描画して、枠の一覧が表示されるまで待つ関数。
// routes: Routes 追加・上書きする偽のルート。
// 戻り値: renderLoggedIn の結果。
async function renderSubmitPage(routes: Routes = {}) {
  const rendered = await renderLoggedIn(<SubmitPage />, { routes: { ...buildSlotsRoutes(), ...routes } });
  await waitFor(() => expect(getCalendarCell(25).textContent).toContain("昼 1/3"));
  return rendered;
}

describe("枠の一覧の表示", () => {
  it("カレンダーに見える月の枠をサーバーから取得し、「昼 1/3」の形で確定人数を出す", async () => {
    // 2026年11月のカレンダーは 11/1(日) から 12/5(土) まで
    const { calls } = await renderSubmitPage();
    expect(screen.getByText("2026年11月")).toBeTruthy();
    expect(callsTo(calls, "GET /slots").map((call) => call.query.get("month"))).toEqual(["2026-11", "2026-12"]);
    expect(getCalendarCell(25).className).toContain("is-open");
  });

  it("見えている翌月の日付も、次の月に切り替えずに提出できる", async () => {
    const { calls } = await renderSubmitPage({
      "POST /shifts": () => ok(makeShift({ slot_key: "2026-12-01-lunch" }), 201),
    });
    expect(getOutsideCell(1).className).toContain("is-open");

    fireEvent.click(getOutsideCell(1));
    fireEvent.click(screen.getByRole("button", { name: /^ランチ/ }));
    fireEvent.click(screen.getByRole("button", { name: "提出する" }));

    expect(await screen.findByText(/12\/1\(火\) ランチ のシフトが確定しました/)).toBeTruthy();
    expect(callsTo(calls, "POST /shifts")[0].body).toMatchObject({ slot_key: "2026-12-01-lunch" });
  });

  it("取得するまでは「読み込み中」を出す", async () => {
    // 止めておいた応答・操作を終わらせる関数。中身は後で入れる。
    let release: () => void = () => undefined;
    const pending = new Promise<void>((resolve) => {
      release = resolve;
    });
    await renderLoggedIn(<SubmitPage />, {
      routes: {
        "GET /slots": async (request) => {
          await pending;
          return ok(makeMonthSlots(request.query.get("month") ?? "2026-11", SLOT_OVERRIDES));
        },
      },
    });
    expect(screen.getByText("読み込み中…")).toBeTruthy();
    release();
    await waitFor(() => expect(screen.queryByText("読み込み中…")).toBeNull());
  });

  it("取得に失敗したら、エラーを出す", async () => {
    await renderLoggedIn(<SubmitPage />, {
      routes: { "GET /slots": () => fail(500, "unknown_error", "サーバーでエラーが起きました") },
    });
    expect(await screen.findByText("サーバーでエラーが起きました")).toBeTruthy();
  });

  it("満員の枠は「夜 3/3」と出す", async () => {
    await renderSubmitPage();
    expect(getCalendarCell(26).textContent).toContain("夜 3/3");
  });

  it("押せる枠が1つも無い日（日曜・営業しない日）は、グレーで表示する", async () => {
    await renderSubmitPage();
    expect(getCalendarCell(29).className).toContain("is-disabled");
    expect(getCalendarCell(27).className).toContain("is-disabled");
    expect(getCalendarCell(25).className).not.toContain("is-disabled");
  });

  it("月を切り替えると、その月の枠を取得し直す", async () => {
    const { calls } = await renderSubmitPage();
    fireEvent.click(screen.getByRole("button", { name: "次の月" }));

    expect(await screen.findByText("2026年12月")).toBeTruthy();
    // 12月のカレンダーは 11/29 から 1/2 まで
    await waitFor(() =>
      expect(
        callsTo(calls, "GET /slots")
          .slice(2)
          .map((call) => call.query.get("month")),
      ).toEqual(["2026-11", "2026-12", "2027-01"]),
    );
  });

  it("月を素早く切り替えても、古い月の応答で表示を上書きしない", async () => {
    // 止めておいた応答・操作を終わらせる関数。中身は後で入れる。
    let releaseNovember: () => void = () => undefined;
    let novemberRequests = 0;
    let decemberRequests = 0;
    await renderLoggedIn(<SubmitPage />, {
      routes: {
        "GET /slots": async (request) => {
          const month = request.query.get("month") ?? "2026-11";
          // 最初の画面(11月)の応答は、12月の画面の応答より後に返す
          const isFirstNovember = month === "2026-11" && ++novemberRequests === 1;
          if (isFirstNovember) {
            await new Promise<void>((resolve) => {
              releaseNovember = resolve;
            });
          }
          // 古い応答だと分かるように、最初の画面が取得する12月分だけ 12/1 を 2人にする
          const isFirstDecember = month === "2026-12" && ++decemberRequests === 1;
          return ok(makeMonthSlots(month, isFirstDecember ? { "2026-12-01-lunch": { confirmed_count: 2 } } : {}));
        },
      },
    });
    fireEvent.click(screen.getByRole("button", { name: "次の月" }));
    await waitFor(() => expect(getCalendarCell(1).textContent).toContain("昼 0/3"));

    releaseNovember();

    // 古い11月の応答が届いても、12月の表示のまま
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(screen.getByText("2026年12月")).toBeTruthy();
    expect(getCalendarCell(1).textContent).toContain("昼 0/3");
  });
});

describe("ポップアップの枠の選択（押せるかはサーバーの判定）", () => {
  it("日付を押すまではポップアップを出さず、押すとポップアップで枠を出す", async () => {
    await renderSubmitPage();
    expect(screen.queryByRole("dialog")).toBeNull();

    fireEvent.click(getCalendarCell(25));

    const dialog = screen.getByRole("dialog");
    expect(dialog.getAttribute("aria-label")).toBe("11/25(水) の枠");
    expect(within(dialog).getByRole("button", { name: /^ランチ/ })).toBeTruthy();
    expect(within(dialog).getByRole("button", { name: /^ディナー/ })).toBeTruthy();
  });

  it.each([
    [29, "ランチ", "日曜は休みです"],
    [27, "ランチ", "営業しない日です"],
    [24, "ランチ", "提出期限を過ぎています"],
    [26, "ディナー", "満員です"],
  ] as const)("%i日の%sは押せず、「%s」と理由を出す", async (day, slotName, reason) => {
    await renderSubmitPage();
    const button = openSlot(day, slotName);
    expect(button.disabled).toBe(true);
    expect(button.textContent).toContain(reason);
  });

  it("受付開始前の枠は押せない", async () => {
    await renderSubmitPage();
    fireEvent.click(screen.getByRole("button", { name: "次の月" }));
    await screen.findByText("2026年12月");
    await waitFor(() => expect(getCalendarCell(2).textContent).toContain("夜 0/3"));

    const button = openSlot(2, "ランチ");
    expect(button.disabled).toBe(true);
    expect(button.textContent).toContain("まだ受付が始まっていません");
  });

  it("空きのある枠は押せて、「空きあり（1/3人）」と出す", async () => {
    await renderSubmitPage();
    const button = openSlot(25, "ランチ");
    expect(button.disabled).toBe(false);
    expect(button.textContent).toContain("空きあり（1/3人）");
  });

  it("枠を選ぶと、時間の初期値が入った入力欄が、ポップアップの中に出る", async () => {
    await renderSubmitPage();
    fireEvent.click(openSlot(25, "ランチ"));

    const dialog = screen.getByRole("dialog");
    expect((within(dialog).getByLabelText("開始") as HTMLInputElement).value).toBe("11:00");
    expect((within(dialog).getByLabelText("終了") as HTMLInputElement).value).toBe("15:00");
    expect(within(dialog).getByText("11/25(水) ランチ を提出")).toBeTruthy();
  });
});

describe("提出", () => {
  it("入力内容をサーバーに送り、確定したらポップアップを閉じて確定を表示し、人数を取得し直す", async () => {
    let confirmed = 1;
    const { calls } = await renderSubmitPage({
      "GET /slots": (request) =>
        ok(
          makeMonthSlots(request.query.get("month") ?? "2026-11", {
            ...SLOT_OVERRIDES,
            "2026-11-25-lunch": { confirmed_count: confirmed },
          }),
        ),
      "POST /shifts": () => {
        confirmed = 2;
        return ok(makeShift({ id: 9, slot_key: "2026-11-25-lunch" }), 201);
      },
    });
    fireEvent.click(openSlot(25, "ランチ"));
    fireEvent.change(screen.getByLabelText("終了"), { target: { value: "14:30" } });
    fireEvent.change(screen.getByLabelText("備考"), { target: { value: "よろしく" } });

    fireEvent.click(screen.getByRole("button", { name: "提出する" }));

    expect(await screen.findByText(/11\/25\(水\) ランチ のシフトが確定しました/)).toBeTruthy();
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(callsTo(calls, "POST /shifts")[0].body).toEqual({
      slot_key: "2026-11-25-lunch",
      start_time: "11:00",
      end_time: "14:30",
      note: "よろしく",
    });
    await waitFor(() => expect(getCalendarCell(25).textContent).toContain("昼 2/3"));
  });

  it("提出している間は、ボタンが「提出中…」で押せない（二重送信を防ぐ）", async () => {
    // 止めておいた応答・操作を終わらせる関数。中身は後で入れる。
    let release: () => void = () => undefined;
    await renderSubmitPage({
      "POST /shifts": () =>
        new Promise((resolve) => {
          release = () => resolve(ok(makeShift({ slot_key: "2026-11-25-lunch" }), 201));
        }),
    });
    fireEvent.click(openSlot(25, "ランチ"));
    fireEvent.click(screen.getByRole("button", { name: "提出する" }));

    const busyButton = (await screen.findByRole("button", { name: "提出中…" })) as HTMLButtonElement;
    expect(busyButton.disabled).toBe(true);

    release();
    await screen.findByText(/のシフトが確定しました/);
  });
});

describe("提出に失敗したとき（画面に出る内容）", () => {
  it("満員で落ちたら、通常の失敗と区別した表示で、別の空き枠を案内する。ポップアップは開いたまま", async () => {
    let confirmed = 1;
    const { calls } = await renderSubmitPage({
      "GET /slots": (request) =>
        ok(
          makeMonthSlots(request.query.get("month") ?? "2026-11", {
            ...SLOT_OVERRIDES,
            "2026-11-25-lunch": { confirmed_count: confirmed },
          }),
        ),
      "POST /shifts": () => {
        // 押している間に、他の人が先に確定して満員になった
        confirmed = 3;
        return addExtra(fail(409, "slot_full", "すでに枠が埋まっていました。別の日を選んでください"), {
          alternatives: ["2026-11-25-dinner", "2026-11-26-lunch"],
        });
      },
    });
    fireEvent.click(openSlot(25, "ランチ"));
    fireEvent.click(screen.getByRole("button", { name: "提出する" }));

    const message = await screen.findByText(/すでに枠が埋まっていました/);
    const box = message.closest(".message") as HTMLElement;
    expect(box.className).toContain("message-full");
    expect(box.className).not.toContain("message-error");
    expect(within(box).getByText("11/25(水) ディナー")).toBeTruthy();
    expect(within(box).getByText("11/26(木) ランチ")).toBeTruthy();
    expect(screen.getByRole("dialog")).toBeTruthy();
    // 満員になった最新の人数に、カレンダーを更新する
    await waitFor(() => expect(getCalendarCell(25).textContent).toContain("昼 3/3"));
    expect(callsTo(calls, "GET /slots").length).toBeGreaterThanOrEqual(2);
  });

  it("満員以外の失敗（入力エラーなど）は、エラーの色で、サーバーの説明を出す", async () => {
    await renderSubmitPage({
      "POST /shifts": () => fail(422, "invalid_time", "終了時刻は開始時刻より後にしてください"),
    });
    fireEvent.click(openSlot(25, "ランチ"));
    fireEvent.change(screen.getByLabelText("終了"), { target: { value: "10:00" } });
    fireEvent.click(screen.getByRole("button", { name: "提出する" }));

    const error = await screen.findByText("終了時刻は開始時刻より後にしてください");
    expect((error.closest(".message") as HTMLElement).className).toContain("message-error");
    expect(screen.getByRole("dialog")).toBeTruthy();
  });

  it("二重提出などの失敗も、サーバーの説明をそのまま出す", async () => {
    await renderSubmitPage({
      "POST /shifts": () => fail(409, "already_submitted", "この枠はすでに提出済みです"),
    });
    fireEvent.click(openSlot(25, "ランチ"));
    fireEvent.click(screen.getByRole("button", { name: "提出する" }));
    expect(await screen.findByText("この枠はすでに提出済みです")).toBeTruthy();
  });

  it("通信に失敗したら、通信の失敗として案内する（満員と区別する）", async () => {
    await renderSubmitPage({ "POST /shifts": () => Promise.reject(new TypeError("Failed to fetch")) });
    fireEvent.click(openSlot(25, "ランチ"));
    fireEvent.click(screen.getByRole("button", { name: "提出する" }));

    const error = await screen.findByText(/通信に失敗しました/);
    expect((error.closest(".message") as HTMLElement).className).toContain("message-error");
  });

  it("失敗しても、もう一度提出できる（ボタンが戻る）", async () => {
    let attempts = 0;
    await renderSubmitPage({
      "POST /shifts": () => {
        attempts += 1;
        return attempts === 1
          ? fail(422, "invalid_time", "終了時刻は開始時刻より後にしてください")
          : ok(makeShift({ slot_key: "2026-11-25-lunch" }), 201);
      },
    });
    fireEvent.click(openSlot(25, "ランチ"));
    fireEvent.click(screen.getByRole("button", { name: "提出する" }));
    await screen.findByText("終了時刻は開始時刻より後にしてください");

    fireEvent.click(await screen.findByRole("button", { name: "提出する" }));

    expect(await screen.findByText(/のシフトが確定しました/)).toBeTruthy();
  });
});

describe("ポップアップの閉じ方・戻り方", () => {
  it("入力欄で「戻る」を押すと枠の選択に戻り、ポップアップは開いたまま", async () => {
    await renderSubmitPage();
    fireEvent.click(openSlot(25, "ランチ"));
    expect(screen.getByRole("button", { name: "提出する" })).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "戻る" }));

    expect(screen.getByRole("dialog")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "提出する" })).toBeNull();
    expect(screen.getByRole("button", { name: /^ランチ/ })).toBeTruthy();
  });

  it("枠の選択で「戻る」を押すと、ポップアップを閉じる", async () => {
    await renderSubmitPage();
    fireEvent.click(getCalendarCell(25));
    fireEvent.click(screen.getByRole("button", { name: "戻る" }));
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("失敗のあとに「戻る」を押すと、エラー表示も消える", async () => {
    await renderSubmitPage({
      "POST /shifts": () => fail(422, "invalid_time", "終了時刻は開始時刻より後にしてください"),
    });
    fireEvent.click(openSlot(25, "ランチ"));
    fireEvent.click(screen.getByRole("button", { name: "提出する" }));
    await screen.findByText("終了時刻は開始時刻より後にしてください");

    fireEvent.click(screen.getByRole("button", { name: "戻る" }));

    expect(screen.queryByText("終了時刻は開始時刻より後にしてください")).toBeNull();
  });

  it("下のボタンは、戻るが左・提出するが右の順に並ぶ", async () => {
    await renderSubmitPage();
    fireEvent.click(openSlot(25, "ランチ"));
    const footerButtons = Array.from(document.querySelectorAll(".modal-footer button")).map(
      (button) => button.textContent,
    );
    expect(footerButtons).toEqual(["戻る", "提出する"]);
  });

  it("「閉じる」・Escキー・背景で閉じる。ポップアップの中を押しても閉じない", async () => {
    await renderSubmitPage();

    fireEvent.click(getCalendarCell(25));
    fireEvent.click(screen.getByRole("button", { name: "閉じる" }));
    expect(screen.queryByRole("dialog")).toBeNull();

    fireEvent.click(getCalendarCell(25));
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("dialog")).toBeNull();

    fireEvent.click(getCalendarCell(25));
    fireEvent.click(screen.getByRole("dialog"));
    expect(screen.getByRole("dialog")).toBeTruthy();
    fireEvent.click(screen.getByTestId("modal-backdrop"));
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("別の日を開くと、前の確定の表示は消える", async () => {
    await renderSubmitPage({ "POST /shifts": () => ok(makeShift({ slot_key: "2026-11-25-lunch" }), 201) });
    fireEvent.click(openSlot(25, "ランチ"));
    fireEvent.click(screen.getByRole("button", { name: "提出する" }));
    await screen.findByText(/のシフトが確定しました/);

    fireEvent.click(getCalendarCell(26));

    expect(screen.queryByText(/のシフトが確定しました/)).toBeNull();
  });

  it("ポップアップを開いている間は、背景のスクロールを止める", async () => {
    await renderSubmitPage();
    fireEvent.click(getCalendarCell(25));
    expect(document.body.style.overflow).toBe("hidden");

    fireEvent.click(screen.getByRole("button", { name: "閉じる" }));
    expect(document.body.style.overflow).not.toBe("hidden");
  });
});

// @vitest-environment jsdom
// 管理画面のテスト。店長・管理人だけが使えること、各タブがサーバー(偽)から取得・送信することを確認する。
// 前提: 時刻固定 2026-11-24(火)。11/25 昼は確定1人、11/29 は日曜、11/27 は営業しない日。

import { fireEvent, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import AdminPage from "@/app/(main)/admin/page";
import type { ClosedDay, Shift, Slot, User } from "@/lib/types";
import { callsTo, fail, noContent, ok, type Routes } from "../fakeApi";
import { MANAGER_USER, WORKER_USER, makeMonthSlots, makeShift } from "../fixtures";
import { renderLoggedIn, setupFixedNow } from "../helpers";

setupFixedNow();

const SATO: User = { email: "sato.jiro@gmail.com", name: "佐藤 次郎", role: "worker", active: true };

const SLOT_OVERRIDES: Record<string, Partial<Slot>> = {
  "2026-11-25-lunch": { confirmed_count: 1 },
  "2026-11-27-lunch": { blocked_reason: "closed_day" },
  "2026-11-27-dinner": { blocked_reason: "closed_day" },
};

// 管理画面の全タブで使う、状態を持つ偽のルートを作る関数。追加・削除が、次の取得に反映される。
// 戻り値: { routes: Routes; store } ルートと、中身を確認・差し替えするための入れ物。
function buildAdminRoutes() {
  const store = {
    users: [WORKER_USER, MANAGER_USER, SATO] as User[],
    shifts: [makeShift({ id: 1 }), makeShift({ id: 2, user_email: SATO.email, user_name: SATO.name })] as Shift[],
    closedDays: [{ date: "2026-11-27", reason: "臨時休業" }] as ClosedDay[],
  };
  const routes: Routes = {
    "GET /slots": (request) => ok(makeMonthSlots(request.query.get("month") ?? "2026-11", SLOT_OVERRIDES)),
    "GET /admin/shifts": () => ok(store.shifts),
    "GET /admin/users": () => ok(store.users),
    "GET /admin/closed-days": () => ok(store.closedDays),
  };
  return { routes, store };
}

// タブを切り替える関数。
// tabName: string タブの表示名。
async function openTab(tabName: string): Promise<void> {
  fireEvent.click(await screen.findByRole("button", { name: tabName }));
}

describe("管理画面の権限", () => {
  it("バイトには操作を見せず、権限がない旨を出し、管理用のAPIは呼ばない", async () => {
    const { calls } = await renderLoggedIn(<AdminPage />, { role: "worker", routes: buildAdminRoutes().routes });

    expect(screen.getByText("この画面は店長・管理人のみ利用できます。")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "許可リスト" })).toBeNull();
    expect(calls.filter((call) => call.path.startsWith("/admin"))).toHaveLength(0);
  });

  it("店長・管理人には4つのタブを出す", async () => {
    await renderLoggedIn(<AdminPage />, { role: "manager", routes: buildAdminRoutes().routes });
    for (const tabName of ["枠の人数", "シフト", "許可リスト", "営業しない日"]) {
      expect(screen.getByRole("button", { name: tabName })).toBeTruthy();
    }
  });
});

describe("枠の人数タブ", () => {
  it("今日から2週間分の枠を、2か月分取得して表示し、日曜と営業しない日は出さない", async () => {
    const { calls } = await renderLoggedIn(<AdminPage />, { role: "manager", routes: buildAdminRoutes().routes });

    expect(await screen.findByLabelText("11/25(水) ランチの上限人数")).toBeTruthy();
    expect(callsTo(calls, "GET /slots").map((call) => call.query.get("month")).sort()).toEqual(["2026-11", "2026-12"]);
    expect(screen.getByLabelText("12/7(月) ランチの上限人数")).toBeTruthy();
    expect(screen.queryByLabelText("11/29(日) ランチの上限人数")).toBeNull();
    expect(screen.queryByLabelText("11/27(金) ランチの上限人数")).toBeNull();
    expect(screen.queryByLabelText("12/8(火) ランチの上限人数")).toBeNull();
  });

  it("確定人数と、現在の上限を表示する。変更するまで「更新」は押せない", async () => {
    await renderLoggedIn(<AdminPage />, { role: "manager", routes: buildAdminRoutes().routes });
    const input = (await screen.findByLabelText("11/25(水) ランチの上限人数")) as HTMLInputElement;

    expect(input.value).toBe("3");
    expect(screen.getAllByText("ランチ（確定 1人）").length).toBeGreaterThan(0);
    expect((screen.getByLabelText("11/25(水) ランチの上限人数を更新") as HTMLButtonElement).disabled).toBe(true);
  });

  it("入力して「更新」を押すと、その枠の上限をサーバーに送り、取得し直す", async () => {
    const { routes } = buildAdminRoutes();
    let capacity = 3;
    const { calls } = await renderLoggedIn(<AdminPage />, {
      role: "manager",
      routes: {
        ...routes,
        "GET /slots": (request) =>
          ok(makeMonthSlots(request.query.get("month") ?? "2026-11", { ...SLOT_OVERRIDES, "2026-11-25-lunch": { confirmed_count: 1, capacity } })),
        "PATCH /admin/slots/2026-11-25-lunch": (request) => {
          capacity = (request.body as { capacity: number }).capacity;
          return ok({ slot_key: "2026-11-25-lunch", capacity });
        },
      },
    });
    const input = await screen.findByLabelText("11/25(水) ランチの上限人数");

    fireEvent.change(input, { target: { value: "5" } });
    fireEvent.click(screen.getByLabelText("11/25(水) ランチの上限人数を更新"));

    await waitFor(() => expect(callsTo(calls, "PATCH /admin/slots/2026-11-25-lunch")).toHaveLength(1));
    expect(callsTo(calls, "PATCH /admin/slots/2026-11-25-lunch")[0].body).toEqual({ capacity: 5 });
    await waitFor(() => expect((screen.getByLabelText("11/25(水) ランチの上限人数") as HTMLInputElement).value).toBe("5"));
  });

  it("確定済み人数未満はサーバーが拒否し、その説明を出す。入力は残る", async () => {
    const { routes } = buildAdminRoutes();
    await renderLoggedIn(<AdminPage />, {
      role: "manager",
      routes: {
        ...routes,
        "PATCH /admin/slots/2026-11-25-lunch": () =>
          fail(409, "capacity_below_confirmed", "確定済みが1人のため、それ未満にはできません"),
      },
    });
    const input = await screen.findByLabelText("11/25(水) ランチの上限人数");

    fireEvent.change(input, { target: { value: "0" } });
    fireEvent.click(screen.getByLabelText("11/25(水) ランチの上限人数を更新"));

    expect(await screen.findByText("確定済みが1人のため、それ未満にはできません")).toBeTruthy();
    expect((screen.getByLabelText("11/25(水) ランチの上限人数") as HTMLInputElement).value).toBe("0");
  });

  it("取得に失敗したら、エラーを出す", async () => {
    await renderLoggedIn(<AdminPage />, {
      role: "manager",
      routes: { ...buildAdminRoutes().routes, "GET /slots": () => fail(500, "unknown_error", "サーバーでエラーが起きました") },
    });
    expect(await screen.findByText("サーバーでエラーが起きました")).toBeTruthy();
  });
});

describe("シフトタブ", () => {
  it("全員の確定済みシフトを、取消ボタンつきで表示する", async () => {
    await renderLoggedIn(<AdminPage />, { role: "manager", routes: buildAdminRoutes().routes });
    await openTab("シフト");

    expect(await screen.findAllByRole("button", { name: "取消" })).toHaveLength(2);
    expect(screen.getByText(/佐藤 次郎\s11:00〜15:00/)).toBeTruthy();
  });

  it("確認でOKするとサーバーに取消を送り、一覧から減る", async () => {
    vi.spyOn(window, "confirm").mockReturnValue(true);
    const { routes, store } = buildAdminRoutes();
    const { calls } = await renderLoggedIn(<AdminPage />, {
      role: "manager",
      routes: {
        ...routes,
        "DELETE /admin/shifts/1": () => {
          store.shifts = store.shifts.filter((shift) => shift.id !== 1);
          return noContent();
        },
      },
    });
    await openTab("シフト");

    fireEvent.click((await screen.findAllByRole("button", { name: "取消" }))[0]);

    await waitFor(() => expect(screen.getAllByRole("button", { name: "取消" })).toHaveLength(1));
    expect(callsTo(calls, "DELETE /admin/shifts/1")).toHaveLength(1);
  });

  it("確認でやめると、送らない", async () => {
    vi.spyOn(window, "confirm").mockReturnValue(false);
    const { calls } = await renderLoggedIn(<AdminPage />, { role: "manager", routes: buildAdminRoutes().routes });
    await openTab("シフト");

    fireEvent.click((await screen.findAllByRole("button", { name: "取消" }))[0]);

    expect(calls.filter((call) => call.method === "DELETE")).toHaveLength(0);
  });

  it("手動追加は、選んだ利用者・日付・枠をサーバーに送り、一覧に反映する", async () => {
    const { routes, store } = buildAdminRoutes();
    const { calls } = await renderLoggedIn(<AdminPage />, {
      role: "manager",
      routes: {
        ...routes,
        "POST /admin/shifts": (request) => {
          const body = request.body as { user_email: string; slot_key: string };
          const added = makeShift({ id: 3, user_email: body.user_email, user_name: SATO.name, slot_key: body.slot_key });
          store.shifts = [...store.shifts, added];
          return ok(added, 201);
        },
      },
    });
    await openTab("シフト");
    await screen.findAllByRole("button", { name: "取消" });

    fireEvent.change(screen.getByLabelText("利用者"), { target: { value: SATO.email } });
    fireEvent.change(screen.getByLabelText("日付"), { target: { value: "2026-11-26" } });
    fireEvent.change(screen.getByLabelText("枠"), { target: { value: "dinner" } });
    fireEvent.click(screen.getByRole("button", { name: "追加する" }));

    await waitFor(() => expect(screen.getAllByRole("button", { name: "取消" })).toHaveLength(3));
    expect(callsTo(calls, "POST /admin/shifts")[0].body).toEqual({
      user_email: SATO.email,
      slot_key: "2026-11-26-dinner",
      start_time: "17:00",
      end_time: "22:00",
      note: "手動追加",
    });
  });

  it("満員の枠への手動追加は、サーバーの説明を出して、一覧は変わらない", async () => {
    const { routes } = buildAdminRoutes();
    await renderLoggedIn(<AdminPage />, {
      role: "manager",
      routes: {
        ...routes,
        "POST /admin/shifts": () => fail(409, "slot_full", "すでに枠が埋まっていました。別の日を選んでください"),
      },
    });
    await openTab("シフト");
    await screen.findAllByRole("button", { name: "取消" });

    fireEvent.click(screen.getByRole("button", { name: "追加する" }));

    expect(await screen.findByText("すでに枠が埋まっていました。別の日を選んでください")).toBeTruthy();
    expect(screen.getAllByRole("button", { name: "取消" })).toHaveLength(2);
  });
});

describe("許可リストタブ", () => {
  it("登録済みの利用者を表示する", async () => {
    await renderLoggedIn(<AdminPage />, { role: "manager", routes: buildAdminRoutes().routes });
    await openTab("許可リスト");

    expect(await screen.findByText("sato.jiro@gmail.com")).toBeTruthy();
    expect(screen.getAllByText("店長・管理人").length).toBeGreaterThan(0);
  });

  it("追加すると、メール・名前・ロールをサーバーに送り、入力欄を空にして一覧に反映する", async () => {
    const { routes, store } = buildAdminRoutes();
    const { calls } = await renderLoggedIn(<AdminPage />, {
      role: "manager",
      routes: {
        ...routes,
        "POST /admin/users": (request) => {
          const body = request.body as { email: string; name: string; role: "worker" | "manager" };
          const added: User = { ...body, active: true };
          store.users = [...store.users, added];
          return ok(added, 201);
        },
      },
    });
    await openTab("許可リスト");
    await screen.findByText("sato.jiro@gmail.com");

    fireEvent.change(screen.getByLabelText("メールアドレス（@gmail.com）"), { target: { value: "new@gmail.com" } });
    fireEvent.change(screen.getByLabelText("名前"), { target: { value: "新人 一郎" } });
    fireEvent.change(screen.getByLabelText("ロール"), { target: { value: "manager" } });
    fireEvent.click(screen.getByRole("button", { name: "追加する" }));

    expect(await screen.findByText("new@gmail.com")).toBeTruthy();
    expect(callsTo(calls, "POST /admin/users")[0].body).toEqual({ email: "new@gmail.com", name: "新人 一郎", role: "manager" });
    expect((screen.getByLabelText("名前") as HTMLInputElement).value).toBe("");
  });

  it("@gmail.com 以外などでサーバーが拒否したら、説明を出して、入力は残す", async () => {
    await renderLoggedIn(<AdminPage />, {
      role: "manager",
      routes: {
        ...buildAdminRoutes().routes,
        "POST /admin/users": () => fail(422, "invalid_email", "@gmail.com のアドレスのみ登録できます"),
      },
    });
    await openTab("許可リスト");
    await screen.findByText("sato.jiro@gmail.com");

    fireEvent.change(screen.getByLabelText("メールアドレス（@gmail.com）"), { target: { value: "x@example.com" } });
    fireEvent.click(screen.getByRole("button", { name: "追加する" }));

    expect(await screen.findByText("@gmail.com のアドレスのみ登録できます")).toBeTruthy();
    expect((screen.getByLabelText("メールアドレス（@gmail.com）") as HTMLInputElement).value).toBe("x@example.com");
  });

  it("店長・管理人の削除ボタンは、自分以外の分も無効で、バイトは削除できる", async () => {
    const { routes, store } = buildAdminRoutes();
    store.users = [...store.users, { email: "boss2@gmail.com", name: "副店長", role: "manager", active: true }];
    const { calls } = await renderLoggedIn(<AdminPage />, {
      role: "manager",
      routes: {
        ...routes,
        "DELETE /admin/users/sato.jiro@gmail.com": () => noContent(),
      },
    });
    await openTab("許可リスト");
    await screen.findByText("sato.jiro@gmail.com");
    const deleteButtons = screen.getAllByRole("button", { name: "削除" }) as HTMLButtonElement[];
    // 登録順: 田中(バイト)、店長 花子(自分)、佐藤(バイト)、副店長(自分以外の店長・管理人)
    expect(deleteButtons.map((button) => button.disabled)).toEqual([false, true, false, true]);

    store.users = store.users.filter((user) => user.email !== SATO.email);
    fireEvent.click(deleteButtons[2]);

    await waitFor(() => expect(screen.queryByText("sato.jiro@gmail.com")).toBeNull());
    expect(calls.some((call) => call.method === "DELETE")).toBe(true);
  });
});

describe("営業しない日タブ", () => {
  it("設定済みの日を表示する", async () => {
    await renderLoggedIn(<AdminPage />, { role: "manager", routes: buildAdminRoutes().routes });
    await openTab("営業しない日");
    expect(await screen.findByText(/11\/27\(金\)\s臨時休業/)).toBeTruthy();
  });

  it("追加すると日付と理由をサーバーに送り、一覧に反映して、入力欄を空にする", async () => {
    const { routes, store } = buildAdminRoutes();
    const { calls } = await renderLoggedIn(<AdminPage />, {
      role: "manager",
      routes: {
        ...routes,
        "POST /admin/closed-days": (request) => {
          const added = request.body as ClosedDay;
          store.closedDays = [...store.closedDays, added];
          return ok(added, 201);
        },
      },
    });
    await openTab("営業しない日");
    await screen.findByText(/11\/27\(金\)\s臨時休業/);

    fireEvent.change(screen.getByLabelText("日付"), { target: { value: "2026-12-31" } });
    fireEvent.change(screen.getByLabelText("理由（祝日、臨時休業など）"), { target: { value: "年末休業" } });
    fireEvent.click(screen.getByRole("button", { name: "追加する" }));

    expect(await screen.findByText(/年末休業/)).toBeTruthy();
    expect(callsTo(calls, "POST /admin/closed-days")[0].body).toEqual({ date: "2026-12-31", reason: "年末休業" });
    expect((screen.getByLabelText("日付") as HTMLInputElement).value).toBe("");
  });

  it("すでに設定済みの日は、サーバーの説明を出す", async () => {
    await renderLoggedIn(<AdminPage />, {
      role: "manager",
      routes: {
        ...buildAdminRoutes().routes,
        "POST /admin/closed-days": () => fail(409, "closed_day_exists", "すでに設定されています"),
      },
    });
    await openTab("営業しない日");
    await screen.findByText(/11\/27\(金\)\s臨時休業/);

    fireEvent.change(screen.getByLabelText("日付"), { target: { value: "2026-11-27" } });
    fireEvent.click(screen.getByRole("button", { name: "追加する" }));

    expect(await screen.findByText("すでに設定されています")).toBeTruthy();
  });

  it("削除すると、その日をサーバーに送り、一覧から消える", async () => {
    const { routes, store } = buildAdminRoutes();
    const { calls } = await renderLoggedIn(<AdminPage />, {
      role: "manager",
      routes: {
        ...routes,
        "DELETE /admin/closed-days/2026-11-27": () => {
          store.closedDays = [];
          return noContent();
        },
      },
    });
    await openTab("営業しない日");
    await screen.findByText(/11\/27\(金\)\s臨時休業/);

    fireEvent.click(screen.getByRole("button", { name: "削除" }));

    await waitFor(() => expect(screen.queryByText(/11\/27\(金\)\s臨時休業/)).toBeNull());
    expect(callsTo(calls, "DELETE /admin/closed-days/2026-11-27")).toHaveLength(1);
  });
});

describe("タブの切り替え", () => {
  it("タブを切り替えると、前のタブのエラー表示は消える", async () => {
    await renderLoggedIn(<AdminPage />, {
      role: "manager",
      routes: {
        ...buildAdminRoutes().routes,
        "POST /admin/closed-days": () => fail(409, "closed_day_exists", "すでに設定されています"),
      },
    });
    await openTab("営業しない日");
    await screen.findByText(/11\/27\(金\)\s臨時休業/);
    fireEvent.change(screen.getByLabelText("日付"), { target: { value: "2026-11-27" } });
    fireEvent.click(screen.getByRole("button", { name: "追加する" }));
    await screen.findByText("すでに設定されています");

    await openTab("許可リスト");

    expect(screen.queryByText("すでに設定されています")).toBeNull();
  });
});

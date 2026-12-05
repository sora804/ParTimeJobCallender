// @vitest-environment jsdom
// API通信の部品のテスト。リクエストの組み立てと、応答・エラーの扱いを確認する。

import { afterEach, describe, expect, it, vi } from "vitest";
import { callsTo, fail, installFakeApi, noContent, ok, withExtra } from "@/tests/fakeApi";
import { api, ApiError, describeError, setUnauthorizedHandler } from "./api";

afterEach(() => {
  setUnauthorizedHandler(null);
  vi.unstubAllGlobals();
});

describe("リクエストの組み立て", () => {
  // 各API関数が、期待どおりのメソッド・パス・本文で呼ばれるかを確認する対応表。
  // name: 関数名。call: 呼び出し。key: 期待する「メソッド パス」。expectedBody: 期待する本文。
  const cases: { name: string; call: () => Promise<unknown>; key: string; expectedBody: unknown }[] = [
    { name: "getCurrentUser", call: () => api.getCurrentUser(), key: "GET /auth/me", expectedBody: undefined },
    { name: "loginWithDevEmail", call: () => api.loginWithDevEmail("a@gmail.com"), key: "POST /auth/dev-login", expectedBody: { email: "a@gmail.com" } },
    { name: "loginWithGoogle", call: () => api.loginWithGoogle("tok"), key: "POST /auth/google", expectedBody: { id_token: "tok" } },
    { name: "logout", call: () => api.logout(), key: "POST /auth/logout", expectedBody: undefined },
    { name: "createShift", call: () => api.createShift({ slot_key: "2026-11-25-lunch", start_time: "11:00", end_time: "15:00", note: "n" }), key: "POST /shifts", expectedBody: { slot_key: "2026-11-25-lunch", start_time: "11:00", end_time: "15:00", note: "n" } },
    { name: "listMyShifts", call: () => api.listMyShifts(), key: "GET /shifts/me", expectedBody: undefined },
    { name: "updateShift", call: () => api.updateShift(7, { start_time: "12:00", end_time: "14:00", note: "" }), key: "PATCH /shifts/7", expectedBody: { start_time: "12:00", end_time: "14:00", note: "" } },
    { name: "cancelShift", call: () => api.cancelShift(7), key: "DELETE /shifts/7", expectedBody: undefined },
    { name: "getIncome", call: () => api.getIncome(), key: "GET /income", expectedBody: undefined },
    { name: "updateCapacity", call: () => api.updateCapacity("2026-11-25-lunch", 4), key: "PATCH /admin/slots/2026-11-25-lunch", expectedBody: { capacity: 4 } },
    { name: "listAllShifts", call: () => api.listAllShifts(), key: "GET /admin/shifts", expectedBody: undefined },
    { name: "cancelShiftAsAdmin", call: () => api.cancelShiftAsAdmin(3), key: "DELETE /admin/shifts/3", expectedBody: undefined },
    { name: "addShiftAsAdmin", call: () =>
        api.addShiftAsAdmin("a@gmail.com", {
          slot_key: "2026-11-25-lunch",
          start_time: "11:00",
          end_time: "15:00",
          note: "手動追加",
        }), key: "POST /admin/shifts", expectedBody: { slot_key: "2026-11-25-lunch", start_time: "11:00", end_time: "15:00", note: "手動追加", user_email: "a@gmail.com" } },
    { name: "listUsers", call: () => api.listUsers(), key: "GET /admin/users", expectedBody: undefined },
    { name: "addUser", call: () => api.addUser({ email: "a@gmail.com", name: "A", role: "worker" }), key: "POST /admin/users", expectedBody: { email: "a@gmail.com", name: "A", role: "worker" } },
    { name: "removeUser", call: () => api.removeUser("a@gmail.com"), key: "DELETE /admin/users/a@gmail.com", expectedBody: undefined },
    { name: "listClosedDays", call: () => api.listClosedDays(), key: "GET /admin/closed-days", expectedBody: undefined },
    { name: "addClosedDay", call: () => api.addClosedDay({ date: "2026-12-31", reason: "年末" }), key: "POST /admin/closed-days", expectedBody: { date: "2026-12-31", reason: "年末" } },
    { name: "removeClosedDay", call: () => api.removeClosedDay("2026-12-31"), key: "DELETE /admin/closed-days/2026-12-31", expectedBody: undefined },
  ];

  it.each(cases)("$name は、正しいメソッド・パス・本文で /api に送る", async ({ call, key, expectedBody }) => {
    const fake = installFakeApi({ [key]: () => ok({}) });
    await call();

    expect(fake.calls).toHaveLength(1);
    expect(`${fake.calls[0].method} ${fake.calls[0].path}`).toBe(key);
    expect(fake.calls[0].body).toEqual(expectedBody);
  });

  it("パスに入れる値（メールアドレス・枠のキー）は、URLエンコードして送る", async () => {
    const fake = installFakeApi({
      "DELETE /admin/users/a@gmail.com": () => noContent(),
      "PATCH /admin/slots/2026-11-25-lunch": () => ok({}),
    });
    await api.removeUser("a@gmail.com");
    await api.updateCapacity("2026-11-25-lunch", 4);

    expect(fake.calls[0].rawPath).toBe("/api/admin/users/a%40gmail.com");
    expect(fake.calls[1].rawPath).toBe("/api/admin/slots/2026-11-25-lunch");
  });

  it("枠の一覧は month を、シフト表は week をクエリで送る", async () => {
    const fake = installFakeApi({ "GET /slots": () => ok([]), "GET /schedule": () => ok([]) });
    await api.listSlots("2026-11");
    await api.getSchedule("2026-11-24");

    expect(callsTo(fake.calls, "GET /slots")[0].query.get("month")).toBe("2026-11");
    expect(callsTo(fake.calls, "GET /schedule")[0].query.get("week")).toBe("2026-11-24");
  });

  it("本文のないリクエストには、Content-Type を付けない", async () => {
    const fetchMock = vi.fn(async () => new Response("[]", { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    await api.listMyShifts();
    const init = (fetchMock.mock.calls[0] as unknown as [string, RequestInit])[1];
    expect(init.headers).toBeUndefined();
  });
});

describe("成功の応答", () => {
  it("JSONの本文を返す", async () => {
    installFakeApi({ "GET /income": () => ok({ shift_count: 2, total_hours: 8.5 }) });
    expect(await api.getIncome()).toEqual({ shift_count: 2, total_hours: 8.5 });
  });

  it("204 は本文なし（undefined）で成功する", async () => {
    installFakeApi({ "DELETE /shifts/1": () => noContent() });
    expect(await api.cancelShift(1)).toBeUndefined();
  });
});

describe("失敗の応答", () => {
  it("{code, message} を ApiError にして投げ、追加情報は extra に入る", async () => {
    installFakeApi({
      "POST /shifts": () =>
        withExtra(fail(409, "slot_full", "すでに枠が埋まっていました"), { alternatives: ["2026-11-26-lunch"] }),
    });

    const error = await api.createShift({ slot_key: "x", start_time: "11:00", end_time: "15:00", note: "" }).catch((error) => error);

    expect(error).toBeInstanceOf(ApiError);
    expect(error.status).toBe(409);
    expect(error.code).toBe("slot_full");
    expect(error.message).toBe("すでに枠が埋まっていました");
    expect(error.extra).toEqual({ alternatives: ["2026-11-26-lunch"] });
  });

  it("本文がJSONでないときも、ApiError（既定の説明）にそろえる", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("<html>Bad Gateway</html>", { status: 502 })));
    const error = await api.getIncome().catch((error) => error);
    expect(error).toBeInstanceOf(ApiError);
    expect(error.status).toBe(502);
    expect(error.code).toBe("unknown_error");
    expect(error.message).toContain("もう一度お試しください");
  });

  it("通信そのものに失敗したら、status=0 の network_error にする", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => Promise.reject(new TypeError("Failed to fetch"))));
    const error = await api.getIncome().catch((error) => error);
    expect(error).toBeInstanceOf(ApiError);
    expect(error.status).toBe(0);
    expect(error.code).toBe("network_error");
    expect(error.message).toContain("通信に失敗しました");
  });
});

describe("ログインが切れたとき（401）", () => {
  it("登録した処理を呼ぶ", async () => {
    const handler = vi.fn();
    setUnauthorizedHandler(handler);
    installFakeApi({ "GET /income": () => fail(401, "session_expired", "ログインの有効期限が切れました") });

    await api.getIncome().catch(() => undefined);

    expect(handler).toHaveBeenCalledTimes(1);
    expect(handler.mock.calls[0][0]).toMatchObject({ code: "session_expired", message: "ログインの有効期限が切れました" });
  });

  it("「/auth/me」の401は未ログインの確認にすぎないので、処理を呼ばない", async () => {
    const handler = vi.fn();
    setUnauthorizedHandler(handler);
    installFakeApi({ "GET /auth/me": () => fail(401, "not_logged_in", "ログインしてください") });

    await api.getCurrentUser().catch(() => undefined);

    expect(handler).not.toHaveBeenCalled();
  });

  it("401以外の失敗では呼ばない", async () => {
    const handler = vi.fn();
    setUnauthorizedHandler(handler);
    installFakeApi({ "GET /income": () => fail(403, "forbidden", "権限がありません") });

    await api.getIncome().catch(() => undefined);

    expect(handler).not.toHaveBeenCalled();
  });

  it("処理を解除すると、呼ばれない", async () => {
    const handler = vi.fn();
    setUnauthorizedHandler(handler);
    setUnauthorizedHandler(null);
    installFakeApi({ "GET /income": () => fail(401, "not_logged_in", "ログインしてください") });

    await api.getIncome().catch(() => undefined);

    expect(handler).not.toHaveBeenCalled();
  });
});

describe("describeError", () => {
  it("ApiError ならその説明を返す", () => {
    expect(describeError(new ApiError(409, "x", "説明です"))).toBe("説明です");
  });

  it("それ以外のエラーには、汎用の説明を返す", () => {
    expect(describeError(new Error("内部の詳細"))).toContain("もう一度お試しください");
    expect(describeError("文字列")).not.toContain("文字列");
  });
});

describe("ApiError", () => {
  it("追加情報を付けなければ、extra は空", () => {
    expect(new ApiError(409, "x", "説明です").extra).toEqual({});
  });

  it("withExtra で付けた追加情報が extra に入り、同じエラーが返る", () => {
    const error = new ApiError(409, "slot_full", "満員です");
    expect(error.withExtra({ alternatives: ["2026-11-26-lunch"] })).toBe(error);
    expect(error.extra).toEqual({ alternatives: ["2026-11-26-lunch"] });
  });

  it("withExtra を2回呼ぶと合わさり、同じキーは後の値で上書きされる", () => {
    const error = new ApiError(409, "x", "説明").withExtra({ reason: "sunday", note: "a" }).withExtra({ reason: "full" });
    expect(error.extra).toEqual({ reason: "full", note: "a" });
  });
});

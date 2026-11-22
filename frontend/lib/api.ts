// バックエンド(FastAPI)を呼ぶ部品。
// 呼び先は同じオリジンの `/api/*`。Next.js の rewrites がバックエンドへ転送する（docs/API境界の案.md の案B）。
// なぜ同じオリジン: CORSが要らず、セッションのCookie(HttpOnly)がそのまま送られるため。

import type { ClosedDay, Income, ScheduleDay, Shift, ShiftInput, Slot, User } from "./types";

const API_BASE = "/api";

/** APIが返したエラー。code で分岐して表示を変えられる（例: 同時押下で落ちた slot_full）。 */
export class ApiError extends Error {
  status: number;
  code: string;
  extra: Record<string, unknown>;

  // エラーを作る関数。
  // status: number HTTPステータス。通信自体に失敗したときは0。
  // code: string 機械が読むエラー種別。
  // message: string 利用者に見せてよい説明。
  // extra: Record<string, unknown> 追加情報（例: 別の空き枠の一覧 alternatives）。
  constructor(status: number, code: string, message: string, extra: Record<string, unknown> = {}) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.extra = extra;
  }
}

type UnauthorizedHandler = (error: ApiError) => void;
let unauthorizedHandler: UnauthorizedHandler | null = null;

// ログインが切れたとき(401)に呼ぶ処理を登録する関数。
// なぜ登録式: どの画面のAPI呼び出しでも、同じ「ログイン画面へ戻す」処理を使うため。
// handler: UnauthorizedHandler | null 401のときに呼ぶ関数。nullで解除。
export function setUnauthorizedHandler(handler: UnauthorizedHandler | null): void {
  unauthorizedHandler = handler;
}

// APIを呼んで、結果を返す共通関数。失敗は ApiError にそろえる。
// method: string "GET" "POST" など。
// path: string "/slots?month=2026-11" のように、/api を除いたパス。
// body: unknown JSONで送る本文。無ければ省略。
// 戻り値: Promise<T> 成功時の本文。本文が無い応答(204)は undefined。
async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
  // ブロック: 送信する。通信自体の失敗（オフライン、サーバー停止）は専用のエラーにする
  let response: Response;
  try {
    response = await fetch(`${API_BASE}${path}`, {
      method,
      headers: body === undefined ? undefined : { "Content-Type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new ApiError(0, "network_error", "通信に失敗しました。電波の良いところで、もう一度お試しください。");
  }

  // ブロック: 成功なら本文を返す（204は本文なし）
  if (response.ok) {
    return (response.status === 204 ? undefined : await response.json()) as T;
  }

  // ブロック: 失敗は {code, message, ...} を読み取る。形式が違うときも、ApiErrorにそろえる
  let payload: { code?: string; message?: string } & Record<string, unknown> = {};
  try {
    payload = await response.json();
  } catch {
    // 本文がJSONでない場合は、下の既定値を使う
  }
  const { code, message, ...extra } = payload;
  const error = new ApiError(
    response.status,
    typeof code === "string" ? code : "unknown_error",
    typeof message === "string" ? message : "エラーが発生しました。時間をおいて、もう一度お試しください。",
    extra,
  );

  // ブロック: ログインが切れていたら、登録済みの処理（ログイン画面へ戻す）を呼ぶ
  // 「/auth/me」の401は、未ログインの確認にすぎないので対象外
  if (response.status === 401 && path !== "/auth/me") {
    unauthorizedHandler?.(error);
  }
  throw error;
}

export const api = {
  // ---------- 認証 ----------
  me: () => request<User>("GET", "/auth/me"),
  devLogin: (email: string) => request<User>("POST", "/auth/dev-login", { email }),
  googleLogin: (idToken: string) => request<User>("POST", "/auth/google", { id_token: idToken }),
  logout: () => request<void>("POST", "/auth/logout"),

  // ---------- シフト ----------
  listSlots: (month: string) => request<Slot[]>("GET", `/slots?month=${encodeURIComponent(month)}`),
  createShift: (input: ShiftInput) => request<Shift>("POST", "/shifts", input),
  listMyShifts: () => request<Shift[]>("GET", "/shifts/me"),
  updateShift: (id: number, input: Pick<ShiftInput, "start_time" | "end_time" | "note">) =>
    request<Shift>("PATCH", `/shifts/${id}`, input),
  cancelShift: (id: number) => request<void>("DELETE", `/shifts/${id}`),
  getSchedule: (weekDate: string) => request<ScheduleDay[]>("GET", `/schedule?week=${encodeURIComponent(weekDate)}`),
  getIncome: () => request<Income>("GET", "/income"),

  // ---------- 管理（店長・管理人のみ） ----------
  updateCapacity: (slotKey: string, capacity: number) =>
    request<{ slot_key: string; capacity: number }>("PATCH", `/admin/slots/${encodeURIComponent(slotKey)}`, {
      capacity,
    }),
  adminListShifts: () => request<Shift[]>("GET", "/admin/shifts"),
  adminCancelShift: (id: number) => request<void>("DELETE", `/admin/shifts/${id}`),
  adminAddShift: (userEmail: string, input: ShiftInput) =>
    request<Shift>("POST", "/admin/shifts", { ...input, user_email: userEmail }),
  adminListUsers: () => request<User[]>("GET", "/admin/users"),
  adminAddUser: (user: { email: string; name: string; role: string }) => request<User>("POST", "/admin/users", user),
  adminRemoveUser: (email: string) => request<void>("DELETE", `/admin/users/${encodeURIComponent(email)}`),
  adminListClosedDays: () => request<ClosedDay[]>("GET", "/admin/closed-days"),
  adminAddClosedDay: (closedDay: ClosedDay) => request<ClosedDay>("POST", "/admin/closed-days", closedDay),
  adminRemoveClosedDay: (date: string) => request<void>("DELETE", `/admin/closed-days/${encodeURIComponent(date)}`),
};

// 失敗の原因を、画面に出す文言にする関数。
// error: unknown catchで受け取った値。
// 戻り値: string ApiErrorならその説明、それ以外は汎用の説明。
export function describeError(error: unknown): string {
  return error instanceof ApiError ? error.message : "エラーが発生しました。時間をおいて、もう一度お試しください。";
}

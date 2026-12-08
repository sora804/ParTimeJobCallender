// バックエンド(FastAPI)を呼ぶ部品。
// 呼び先は同じオリジンの `/api/*`。Next.js の rewrites がバックエンドへ転送する（docs-JA/API境界の案.md の案B）。
// なぜ同じオリジン: CORSが要らず、セッションのCookie(HttpOnly)がそのまま送られるため。

import type { ClosedDay, Income, ScheduleDay, Shift, ShiftInput, ShiftTimes, Slot, User } from "./types";

const API_BASE = "/api";

/** 本文の無い成功の応答（DELETE などの 204 No Content）。 */
const HTTP_NO_CONTENT = 204;
/** ログインが切れている応答（401 Unauthorized）。 */
const HTTP_UNAUTHORIZED = 401;
/** 通信自体に失敗したとき（応答が無い）に使う、仮のステータス。 */
const STATUS_NETWORK_FAILURE = 0;

/** ログインの確認だけを行うAPI。401でも「未ログイン」を確かめただけなので、ログイン切れの処理を呼ばない。 */
const LOGIN_CHECK_PATH = "/auth/me";

/** 原因が分からない失敗のときに見せる説明。 */
const GENERIC_ERROR_MESSAGE = "エラーが発生しました。時間をおいて、もう一度お試しください。";
/** 通信自体に失敗したときに見せる説明。 */
const NETWORK_ERROR_MESSAGE = "通信に失敗しました。電波の良いところで、もう一度お試しください。";

/** APIが返したエラー。code で分岐して表示を変えられる（例: 同時押下で落ちた slot_full）。 */
export class ApiError extends Error {
  status: number;
  code: string;
  extra: Record<string, unknown> = {};

  // エラーを作る関数。追加情報が必要なときは withExtra で付ける。
  // status: number HTTPステータス。通信自体に失敗したときは0。
  // code: string 機械が読むエラー種別。
  // message: string 利用者に見せてよい説明。
  constructor(status: number, code: string, message: string) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
  }

  // エラーに追加情報を付ける関数。
  // なぜ別の関数: 追加情報を使うエラーは一部だけなので、作る関数の引数を増やさないため。
  // extra: Record<string, unknown> 追加情報（例: 別の空き枠の一覧 alternatives）。
  // 戻り値: ApiError 追加情報を付けた自分自身。
  withExtra(extra: Record<string, unknown>): ApiError {
    this.extra = { ...this.extra, ...extra };
    return this;
  }
}

/** ログインが切れたときに呼ぶ処理の型。 */
type UnauthorizedHandler = (error: ApiError) => void;

/** ログインが切れたとき(401)に呼ぶ処理を、1つだけ預かる入れ物。 */
class UnauthorizedHandlerRegistry {
  private handler: UnauthorizedHandler | null = null;

  // 処理を登録する関数。前の登録は置き換える。
  // handler: UnauthorizedHandler | null 401のときに呼ぶ関数。nullで解除。
  register(handler: UnauthorizedHandler | null): void {
    this.handler = handler;
  }

  // 登録された処理を呼ぶ関数。登録が無ければ何もしない。
  // error: ApiError ログイン切れのエラー。
  notify(error: ApiError): void {
    this.handler?.(error);
  }
}

/** アプリで1つだけ使う、ログイン切れの処理の入れ物。外からは setUnauthorizedHandler でだけ変更できる。 */
const unauthorizedHandlerRegistry = new UnauthorizedHandlerRegistry();

// ログインが切れたとき(401)に呼ぶ処理を登録する関数。
// なぜ登録式: どの画面のAPI呼び出しでも、同じ「ログイン画面へ戻す」処理を使うため。
// handler: UnauthorizedHandler | null 401のときに呼ぶ関数。nullで解除。
export function setUnauthorizedHandler(handler: UnauthorizedHandler | null): void {
  unauthorizedHandlerRegistry.register(handler);
}

// リクエストを送る関数。通信自体の失敗（オフライン、サーバー停止）は専用の ApiError にする。
// method: string "GET" "POST" など。
// path: string /api を除いたパス。
// body: unknown JSONで送る本文。無ければ undefined。
// 戻り値: Promise<Response> サーバーの応答。
async function sendRequest(method: string, path: string, body: unknown): Promise<Response> {
  // ブロック: 本文があるときだけ、JSONとして送る
  const hasBody = body !== undefined;
  try {
    return await fetch(`${API_BASE}${path}`, {
      method,
      headers: hasBody ? { "Content-Type": "application/json" } : undefined,
      body: hasBody ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new ApiError(STATUS_NETWORK_FAILURE, "network_error", NETWORK_ERROR_MESSAGE);
  }
}

// 失敗の応答を ApiError にする関数。本文が {code, message, ...追加情報} でないときも、既定値でそろえる。
// response: Response 失敗の応答。
// 戻り値: Promise<ApiError> 応答の内容を持つエラー。
async function parseErrorResponse(response: Response): Promise<ApiError> {
  // ブロック: 本文を読む（JSONでない場合は空として扱う）
  let payload: { code?: unknown; message?: unknown } & Record<string, unknown> = {};
  try {
    payload = await response.json();
  } catch {
    // 本文がJSONでない場合は、下の既定値を使う
  }

  // ブロック: code と message を取り出し、残りを追加情報にする
  const { code, message, ...extra } = payload;
  const errorCode = typeof code === "string" ? code : "unknown_error";
  const errorMessage = typeof message === "string" ? message : GENERIC_ERROR_MESSAGE;
  return new ApiError(response.status, errorCode, errorMessage).withExtra(extra);
}

// ログインが切れていたら、登録済みの処理（ログイン画面へ戻す）を呼ぶ関数。
// path: string 呼んだAPIのパス。ログインの確認だけのAPIは対象外。
// error: ApiError 失敗の内容。
function notifyIfLoginExpired(path: string, error: ApiError): void {
  if (error.status !== HTTP_UNAUTHORIZED || path === LOGIN_CHECK_PATH) return;
  unauthorizedHandlerRegistry.notify(error);
}

// APIを呼んで、結果を返す共通関数。失敗は ApiError にそろえる。
// method: string "GET" "POST" など。
// path: string "/slots?month=2026-11" のように、/api を除いたパス。
// body: unknown JSONで送る本文。無ければ省略。
// 戻り値: Promise<T> 成功時の本文。本文が無い応答(204)は undefined。
async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
  // ブロック: 送信して、成功なら本文を返す（204は本文なし）
  const response = await sendRequest(method, path, body);
  if (response.ok) {
    return (response.status === HTTP_NO_CONTENT ? undefined : await response.json()) as T;
  }

  // ブロック: 失敗はエラーにして、ログイン切れなら知らせてから投げる
  const error = await parseErrorResponse(response);
  notifyIfLoginExpired(path, error);
  throw error;
}

export const api = {
  // ---------- 認証 ----------
  // ログイン中の自分を取得する関数。未ログインなら 401 の ApiError。
  getCurrentUser: () => request<User>("GET", LOGIN_CHECK_PATH),
  // 開発用ログインをする関数。email: string ログインするメール。
  loginWithDevEmail: (email: string) => request<User>("POST", "/auth/dev-login", { email }),
  // Googleログインをする関数。idToken: string Googleから受け取ったIDトークン。
  loginWithGoogle: (idToken: string) => request<User>("POST", "/auth/google", { id_token: idToken }),
  // ログアウトする関数。
  logout: () => request<void>("POST", "/auth/logout"),

  // ---------- シフト ----------
  // 月の枠の一覧を取得する関数。month: string "YYYY-MM"。
  listSlots: (month: string) => request<Slot[]>("GET", `/slots?month=${encodeURIComponent(month)}`),
  // シフトを提出する関数。input: ShiftInput 提出内容。
  createShift: (input: ShiftInput) => request<Shift>("POST", "/shifts", input),
  // 自分の確定済みシフトを取得する関数。
  listMyShifts: () => request<Shift[]>("GET", "/shifts/me"),
  // 自分のシフトの時間・備考を変更する関数。id: number シフトのID。input: 新しい時間と備考。
  updateShift: (id: number, input: ShiftTimes) =>
    request<Shift>("PATCH", `/shifts/${id}`, input),
  // 自分のシフトをキャンセルする関数。id: number シフトのID。
  cancelShift: (id: number) => request<void>("DELETE", `/shifts/${id}`),
  // 週のシフト表を取得する関数。weekDate: string その週の任意の日 "YYYY-MM-DD"。
  getSchedule: (weekDate: string) => request<ScheduleDay[]>("GET", `/schedule?week=${encodeURIComponent(weekDate)}`),
  // 予想収入の元データを取得する関数。
  getIncome: () => request<Income>("GET", "/income"),

  // ---------- 管理（店長・管理人のみ） ----------
  // 枠の上限人数を変更する関数。slotKey: string 枠のキー。capacity: number 新しい上限人数。
  updateCapacity: (slotKey: string, capacity: number) =>
    request<{ slot_key: string; capacity: number }>("PATCH", `/admin/slots/${encodeURIComponent(slotKey)}`, {
      capacity,
    }),
  // 全員の確定済みシフトを取得する関数。
  listAllShifts: () => request<Shift[]>("GET", "/admin/shifts"),
  // 管理者として、シフトを取り消す関数。id: number シフトのID。
  cancelShiftAsAdmin: (id: number) => request<void>("DELETE", `/admin/shifts/${id}`),
  // 管理者として、誰かのシフトを追加する関数。userEmail: string 対象の利用者。input: ShiftInput 追加するシフト。
  addShiftAsAdmin: (userEmail: string, input: ShiftInput) =>
    request<Shift>("POST", "/admin/shifts", { ...input, user_email: userEmail }),
  // 許可リストの利用者を取得する関数。
  listUsers: () => request<User[]>("GET", "/admin/users"),
  // 許可リストに利用者を追加する関数。user: 追加する利用者のメール・名前・ロール。
  addUser: (user: { email: string; name: string; role: string }) => request<User>("POST", "/admin/users", user),
  // 許可リストから利用者を削除する関数。email: string 削除する利用者のメール。
  removeUser: (email: string) => request<void>("DELETE", `/admin/users/${encodeURIComponent(email)}`),
  // 営業しない日の一覧を取得する関数。
  listClosedDays: () => request<ClosedDay[]>("GET", "/admin/closed-days"),
  // 営業しない日を追加する関数。closedDay: ClosedDay 日付と理由。
  addClosedDay: (closedDay: ClosedDay) => request<ClosedDay>("POST", "/admin/closed-days", closedDay),
  // 営業しない日を削除する関数。date: string "YYYY-MM-DD"。
  removeClosedDay: (date: string) => request<void>("DELETE", `/admin/closed-days/${encodeURIComponent(date)}`),
};

// 失敗の原因を、画面に出す文言にする関数。
// error: unknown catchで受け取った値。
// 戻り値: string ApiErrorならその説明、それ以外は汎用の説明。
export function describeError(error: unknown): string {
  return error instanceof ApiError ? error.message : GENERIC_ERROR_MESSAGE;
}

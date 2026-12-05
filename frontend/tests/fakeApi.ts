// 画面テスト用の、偽のバックエンド。
// なぜ fetch を差し替える: 画面→lib/api.ts→fetch という本番と同じ経路を通し、送ったリクエスト（パス・本文）と、
// サーバーの応答に対する画面の反応を、どちらも確認できるため。
// 定義していないAPIが呼ばれたらテストを失敗させる（setup.tsx で確認）。呼び出し忘れ・想定外の呼び出しに気づくため。

import { vi } from "vitest";

/** 偽サーバーが受け取ったリクエスト。 */
export type FakeRequest = {
  method: string;
  /** クエリを除いた、デコード後のパス（"/slots"、"/admin/users/a@gmail.com"）。 */
  path: string;
  /** クエリを除いた、送られたままのパス（"/api/admin/users/a%40gmail.com"）。エンコードの確認に使う。 */
  rawPath: string;
  query: URLSearchParams;
  body: unknown;
};

/** 偽サーバーの応答。 */
export type FakeResponse = { status: number; body?: unknown };

/** "GET /slots" のような「メソッド パス」から、応答を返す関数への対応表。 */
export type Routes = Record<string, (request: FakeRequest) => FakeResponse | Promise<FakeResponse>>;

/** 定義していないAPIが呼ばれた記録。setup.tsx が、テストの終わりに空であることを確認する。 */
export const unhandledCalls: string[] = [];

// 成功の応答を作る関数。
// body: unknown 返すJSON。
// status: number ステータス（既定は200）。
// 戻り値: FakeResponse 偽サーバーの応答。
export function ok(body: unknown, status = 200): FakeResponse {
  return { status, body };
}

// 本文のない成功（204）の応答を作る関数。
// 戻り値: FakeResponse 偽サーバーの応答。
export function noContent(): FakeResponse {
  return { status: 204 };
}

// 失敗の応答を作る関数。バックエンドと同じ {code, message} の形にする。追加情報は withExtra で付ける。
// status: number HTTPステータス。
// code: string エラー種別。
// message: string 説明。
// 戻り値: FakeResponse 偽サーバーの応答。
export function fail(status: number, code: string, message: string): FakeResponse {
  return { status, body: { code, message } };
}

// 失敗の応答に、追加情報を足す関数。バックエンドの {code, message, ...追加情報} の形にする。
// failure: FakeResponse fail で作った応答。
// extra: Record<string, unknown> 追加情報（例: 別の空き枠の一覧 alternatives）。
// 戻り値: FakeResponse 追加情報を足した応答。
export function withExtra(failure: FakeResponse, extra: Record<string, unknown>): FakeResponse {
  return { ...failure, body: { ...(failure.body as Record<string, unknown>), ...extra } };
}

// fetch を偽サーバーに差し替える関数。
// routes: Routes 「メソッド パス」→応答の対応表。
// 戻り値: { calls: FakeRequest[]; routes: Routes } 受け取ったリクエストの記録と、後から応答を書き換えるための対応表。
export function installFakeApi(routes: Routes) {
  const calls: FakeRequest[] = [];

  const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    // ブロック: リクエストを分解して記録する（"/api" は取り除く）
    const url = new URL(String(input), "http://localhost");
    const method = (init?.method ?? "GET").toUpperCase();
    const path = decodeURIComponent(url.pathname).replace(/^\/api/, "");
    const body = typeof init?.body === "string" ? JSON.parse(init.body) : undefined;
    const request: FakeRequest = { method, path, rawPath: url.pathname, query: url.searchParams, body };
    calls.push(request);

    // ブロック: 定義された応答を返す。無ければ記録して 599 を返す
    const handler = routes[`${method} ${path}`];
    if (!handler) {
      unhandledCalls.push(`${method} ${path}`);
      return new Response(JSON.stringify({ code: "unhandled_in_test", message: "テストで未定義のAPIです" }), {
        status: 599,
      });
    }
    const response = await handler(request);
    return new Response(response.body === undefined ? null : JSON.stringify(response.body), {
      status: response.status,
      headers: { "Content-Type": "application/json" },
    });
  });

  vi.stubGlobal("fetch", fetchMock);
  return { calls, routes };
}

// 受け取ったリクエストのうち、指定した「メソッド パス」のものだけを取り出す関数。
// calls: FakeRequest[] 記録。
// key: string "POST /shifts" のような指定。
// 戻り値: FakeRequest[] 該当するリクエスト。
export function callsTo(calls: FakeRequest[], key: string): FakeRequest[] {
  return calls.filter((call) => `${call.method} ${call.path}` === key);
}

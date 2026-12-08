// シフト提出の失敗を、画面に出す形に読み替える関数。
// なぜ分ける: 満員で落ちた場合（同時押下）を、通常の失敗と区別して表示するため（docs-JA/frontend: エラー表示の区別）。

import { ApiError, describeError } from "./api";

/** 満員で落ちたことを表す、サーバーのエラー種別。 */
const SLOT_FULL_CODE = "slot_full";

/** 提出の失敗の表示用の情報。 */
export type SubmitFailure = {
  /** 画面に出す説明。 */
  message: string;
  /** 満員で落ちたか。true なら通常の失敗と色・文言を分ける。 */
  isFull: boolean;
  /** 案内する、空きのある別の枠のキー。 */
  alternatives: string[];
};

// 追加情報から、別の空き枠のキーを取り出す関数。形が違うときは空にする。
// extra: Record<string, unknown> サーバーが返した追加情報。
// 戻り値: string[] 枠のキーの一覧。
function readAlternatives(extra: Record<string, unknown>): string[] {
  const { alternatives } = extra;
  if (!Array.isArray(alternatives)) return [];
  return alternatives.filter((slotKey): slotKey is string => typeof slotKey === "string");
}

// 提出で起きたエラーを、表示用の情報にする関数。
// error: unknown 提出で起きたエラー。
// 戻り値: SubmitFailure 表示用の情報。
export function buildSubmitFailure(error: unknown): SubmitFailure {
  // ブロック: 満員で落ちた場合だけ、別の空き枠を案内する
  if (error instanceof ApiError && error.code === SLOT_FULL_CODE) {
    return { message: error.message, isFull: true, alternatives: readAlternatives(error.extra) };
  }

  // ブロック: それ以外は通常の失敗
  return { message: describeError(error), isFull: false, alternatives: [] };
}

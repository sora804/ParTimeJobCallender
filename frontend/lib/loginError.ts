// ログインの失敗を、画面に出す案内文に読み替える関数。

import { ApiError, describeError } from "./api";

/** ログインを拒否されたことを表す、サーバーのエラー種別。 */
const LOGIN_DENIED_CODE = "login_denied";

// ログイン失敗の原因を、画面に出す案内文にする関数。
// なぜ拒否の理由を細かく出さない: 許可リストにいるかなどを外から推測されないよう、サーバーも理由を返さない（docs-JA/backend）。
// error: unknown ログイン処理で起きたエラー。
// 戻り値: string 画面に出す案内文。
export function describeLoginError(error: unknown): string {
  if (error instanceof ApiError && error.code === LOGIN_DENIED_CODE) {
    return "ログインできませんでした。許可されている @gmail.com のアカウントか確認してください。心当たりがなければ、管理人に連絡してください。";
  }
  return describeError(error);
}

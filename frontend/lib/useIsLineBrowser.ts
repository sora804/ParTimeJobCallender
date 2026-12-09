"use client";

// LINEのアプリ内ブラウザで開いているかを調べる部品。
// なぜ必要: Googleがアプリ内ブラウザでのログインを拒否することがあり、案内を出すため。

import { useSyncExternalStore } from "react";

/** LINEのアプリ内ブラウザの User-Agent に含まれる文字列。 */
const LINE_BROWSER_PATTERN = /\bLine\//i;

// 変化を知らせる必要の無い値のための、何もしない購読関数（useSyncExternalStore 用）。
// 戻り値: () => void 購読をやめる関数（何もしない）。
function subscribeNothing(): () => void {
  return () => undefined;
}

// LINEのアプリ内ブラウザで開いているか判定する関数（ブラウザでの値）。
// 戻り値: boolean LINEのアプリ内ブラウザなら true。
function detectLineBrowser(): boolean {
  return LINE_BROWSER_PATTERN.test(navigator.userAgent);
}

// サーバー側の描画での値を返す関数。サーバーには navigator が無いため、常に false。
// 戻り値: boolean 常に false。
function detectLineBrowserOnServer(): boolean {
  return false;
}

// LINEのアプリ内ブラウザかを返すフック。
// なぜ useSyncExternalStore: サーバー側の描画では false、ブラウザでは実際の値、と描画の食い違いなく切り替えられるため。
// 戻り値: boolean LINEのアプリ内ブラウザなら true。
export function useIsLineBrowser(): boolean {
  return useSyncExternalStore(subscribeNothing, detectLineBrowser, detectLineBrowserOnServer);
}

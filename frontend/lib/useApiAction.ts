"use client";

// ボタンを押したときの操作（追加・削除・保存など）を、同じ手順で実行する部品。
// なぜ共通化: 「実行中はボタンを無効にする」「成功したら前のエラー表示を消す」「失敗したら理由を出す」を、
// 画面ごとに書くと食い違いやすいため（横断的関心事）。

import { useState } from "react";
import { describeError } from "./api";

/** 失敗の説明を表示する側に伝える関数。成功したら null を渡して表示を消す。 */
export type ReportError = (message: string | null) => void;

type ApiActionRunner = {
  /** 操作を実行中か。実行中はボタンを無効にするのに使う。 */
  isBusy: boolean;
  /** 操作を実行する。成功なら true、失敗なら false を返す（失敗の説明は reportError に渡す）。 */
  runAction: (action: () => Promise<void>) => Promise<boolean>;
};

// 操作を実行する部品を作るフック。
// reportError: ReportError 失敗の説明を表示する側に伝える関数。
// 戻り値: ApiActionRunner 実行中かどうかと、操作を実行する関数。
export function useApiAction(reportError: ReportError): ApiActionRunner {
  const [isBusy, setIsBusy] = useState(false);

  // 操作を実行し、結果に応じてエラー表示を更新する関数。
  // action: () => Promise<void> 実行する操作（APIの呼び出しと、成功後の画面の更新）。
  // 戻り値: Promise<boolean> 成功なら true。
  const runAction = async (action: () => Promise<void>): Promise<boolean> => {
    setIsBusy(true);
    try {
      await action();
      reportError(null);
      return true;
    } catch (error) {
      reportError(describeError(error));
      return false;
    } finally {
      setIsBusy(false);
    }
  };

  return { isBusy, runAction };
}

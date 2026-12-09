"use client";

// シフトの提出と、その状態（送信中・確定・失敗）を扱う部品。
// なぜ画面から分ける: 画面は表示と入力の選択に集中し、提出の成否の扱いを単体でテストできるようにするため。

import { useCallback, useState } from "react";
import { api } from "./api";
import { buildSubmitFailure, type SubmitFailure } from "./submitFailure";
import type { Shift, ShiftInput } from "./types";

type SubmissionHandlers = {
  /** 確定したときの処理。 */
  onConfirmed: () => void;
  /** 満員で落ちたときの処理。 */
  onFull: () => void;
};

type ShiftSubmission = {
  isSubmitting: boolean;
  /** 直前に確定したシフト。無ければ null。 */
  confirmedShift: Shift | null;
  /** 直前の失敗。無ければ null。 */
  failure: SubmitFailure | null;
  submitShift: (input: ShiftInput) => Promise<void>;
  clearFailure: () => void;
  clearResult: () => void;
};

// シフトを提出する部品を作るフック。
// handlers: SubmissionHandlers 確定したとき・満員だったときの処理。
// 戻り値: ShiftSubmission 提出の状態と操作。
export function useShiftSubmission({ onConfirmed, onFull }: SubmissionHandlers): ShiftSubmission {
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [confirmedShift, setConfirmedShift] = useState<Shift | null>(null);
  const [failure, setFailure] = useState<SubmitFailure | null>(null);

  // 提出する関数。送信中は何もしない。
  // input: ShiftInput 提出内容。
  const submitShift = async (input: ShiftInput): Promise<void> => {
    if (isSubmitting) return;
    setIsSubmitting(true);
    setFailure(null);

    try {
      // ブロック: 提出して、確定を記録する
      setConfirmedShift(await api.createShift(input));
      onConfirmed();
    } catch (error) {
      // ブロック: 失敗を記録する。満員（同時押下で落ちた）なら知らせる
      const submitFailure = buildSubmitFailure(error);
      setFailure(submitFailure);
      if (submitFailure.isFull) onFull();
    } finally {
      setIsSubmitting(false);
    }
  };

  // 失敗の表示を消す関数。
  const clearFailure = useCallback((): void => setFailure(null), []);

  // 確定と失敗の表示を消す関数。
  const clearResult = useCallback((): void => {
    setConfirmedShift(null);
    setFailure(null);
  }, []);

  return { isSubmitting, confirmedShift, failure, submitShift, clearFailure, clearResult };
}

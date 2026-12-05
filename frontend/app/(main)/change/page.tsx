"use client";

// シフト変更画面。自分の確定済みシフトを全件表示し、時間変更・キャンセルをする。
// 提出期限後はボタンを無効にする（表示のため。実際に拒否するのはサーバーで、期限後の操作は 409 deadline_passed になる）。

import { useState } from "react";
import { ShiftTimeFields } from "@/components/ShiftTimeFields";
import { api } from "@/lib/api";
import { formatDateTimeLabel, formatSlotLabel } from "@/lib/format";
import { getSubmissionDeadline, isPastSubmissionDeadline } from "@/lib/rules";
import { sortShiftsBySlot } from "@/lib/shifts";
import type { Shift, ShiftTimes } from "@/lib/types";
import { useApiAction } from "@/lib/useApiAction";
import { useFetch } from "@/lib/useFetch";

/** 編集を始める前の、入力欄の値。 */
const EMPTY_TIMES: ShiftTimes = { start_time: "", end_time: "", note: "" };

// シフト変更画面を表示するコンポーネント。
// 戻り値: JSX 自分のシフトの一覧と、それぞれの変更・キャンセルの操作。
export default function ChangePage() {
  // ブロック: 編集中のシフト・入力・メッセージの状態
  const [editingShiftId, setEditingShiftId] = useState<number | null>(null);
  const [times, setTimes] = useState<ShiftTimes>(EMPTY_TIMES);
  const [actionError, setActionError] = useState<string | null>(null);
  const { isBusy, runAction } = useApiAction(setActionError);

  // ブロック: 自分のシフト一覧をサーバーから取得する（変更・キャンセルのあとは取得し直す）
  const { data: shifts, error: loadError, reload: reloadShifts } = useFetch("my-shifts", () => api.listMyShifts());
  const errorMessage = actionError ?? loadError;
  const now = new Date();
  const myShifts = sortShiftsBySlot(shifts ?? []);

  // 編集を始める関数。現在の値を入力欄に入れる。
  // shift: Shift 編集するシフト。
  const startEditing = (shift: Shift): void => {
    setEditingShiftId(shift.id);
    setTimes({ start_time: shift.start_time, end_time: shift.end_time, note: shift.note });
    setActionError(null);
  };

  // 変更を保存する関数。成功したら編集欄を閉じ、失敗したらメッセージを出して編集欄は開いたままにする。
  // shiftId: number 保存するシフトのID。
  const saveEditing = async (shiftId: number): Promise<void> => {
    await runAction(async () => {
      await api.updateShift(shiftId, times);
      setEditingShiftId(null);
      reloadShifts();
    });
  };

  // キャンセルを確認してから実行する関数。確認でやめたら何もしない。
  // shiftId: number キャンセルするシフトのID。
  const confirmAndCancel = async (shiftId: number): Promise<void> => {
    if (!window.confirm("このシフトをキャンセルします。よろしいですか？")) return;
    await runAction(async () => {
      await api.cancelShift(shiftId);
      reloadShifts();
    });
  };

  return (
    <>
      <h1>シフト変更</h1>
      <p className="muted">提出期限（ランチ: 前日24時、ディナー: 当日15時）までは変更・キャンセルできます。</p>
      {errorMessage && <div className="message message-error">{errorMessage}</div>}
      {shifts === null && !errorMessage && <p>読み込み中…</p>}
      {shifts !== null && myShifts.length === 0 && <p>確定済みのシフトはありません。</p>}

      {myShifts.map((shift) => {
        const isLocked = isPastSubmissionDeadline(shift.slot_key, now);
        return (
          <div key={shift.id} className="card">
            {/* ブロック: シフトの内容と提出期限 */}
            <div className="row-between">
              <strong>{formatSlotLabel(shift.slot_key)}</strong>
              <span className="badge">
                {isLocked ? "期限後" : `期限 ${formatDateTimeLabel(getSubmissionDeadline(shift.slot_key))}`}
              </span>
            </div>
            <div>
              {shift.start_time}〜{shift.end_time}
              {shift.note && <span className="muted">　備考: {shift.note}</span>}
            </div>

            {/* ブロック: 編集中なら入力欄と保存、そうでなければ変更・キャンセルのボタン */}
            {editingShiftId === shift.id ? (
              <>
                <ShiftTimeFields idPrefix={`shift-${shift.id}`} times={times} onChange={setTimes} />
                <div className="row spaced-top-m">
                  <button type="button" disabled={isBusy} onClick={() => void saveEditing(shift.id)}>
                    保存
                  </button>
                  <button type="button" className="button-secondary" onClick={() => setEditingShiftId(null)}>
                    やめる
                  </button>
                </div>
              </>
            ) : (
              <div className="row spaced-top-m">
                <button type="button" disabled={isLocked || isBusy} onClick={() => startEditing(shift)}>
                  シフト変更
                </button>
                <button
                  type="button"
                  className="button-danger"
                  disabled={isLocked || isBusy}
                  onClick={() => void confirmAndCancel(shift.id)}
                >
                  キャンセル
                </button>
              </div>
            )}
          </div>
        );
      })}
    </>
  );
}

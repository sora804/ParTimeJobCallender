"use client";

// シフト変更画面。自分の確定済みシフトを全件表示し、時間変更・キャンセルをする。
// 提出期限後はボタンを無効にする（表示のため。実際に拒否するのはサーバーで、期限後の操作は 409 deadline_passed になる）。

import { useState } from "react";
import { api, describeError } from "@/lib/api";
import { formatSlotLabel } from "@/lib/format";
import { useFetch } from "@/lib/useFetch";
import { getSubmissionDeadline, isPastSubmissionDeadline } from "@/lib/rules";
import type { Shift } from "@/lib/types";

// 日時を "M/D HH:MM" の文字列にする関数。
// date: Date 対象の日時。
// 戻り値: string 表示用の文字列。
function formatDeadline(date: Date): string {
  const hour = String(date.getHours()).padStart(2, "0");
  const minute = String(date.getMinutes()).padStart(2, "0");
  return `${date.getMonth() + 1}/${date.getDate()} ${hour}:${minute}`;
}

export default function ChangePage() {
  // ブロック: 一覧と、編集中のシフト・入力・メッセージの状態
  const [editingShiftId, setEditingShiftId] = useState<number | null>(null);
  const [startTime, setStartTime] = useState("");
  const [endTime, setEndTime] = useState("");
  const [note, setNote] = useState("");
  const [actionError, setActionError] = useState<string | null>(null);
  const [isBusy, setIsBusy] = useState(false);

  // ブロック: 自分のシフト一覧をサーバーから取得する（変更・キャンセルのあとは取得し直す）
  const { data: shifts, error: loadError, reload: reloadShifts } = useFetch("my-shifts", () => api.listMyShifts());
  const errorMessage = actionError ?? loadError;

  const now = new Date();
  const myShifts = [...(shifts ?? [])].sort((a, b) => a.slot_key.localeCompare(b.slot_key));

  // 編集を始める関数。現在の値を入力欄に入れる。
  // shift: Shift 編集するシフト。
  const startEditing = (shift: Shift): void => {
    setEditingShiftId(shift.id);
    setStartTime(shift.start_time);
    setEndTime(shift.end_time);
    setNote(shift.note);
    setActionError(null);
  };

  // 変更を保存する関数。失敗したらメッセージを出して、編集欄は開いたままにする。
  // shiftId: number 保存するシフトのID。
  const saveEditing = async (shiftId: number): Promise<void> => {
    setIsBusy(true);
    try {
      await api.updateShift(shiftId, { start_time: startTime, end_time: endTime, note });
      setEditingShiftId(null);
      setActionError(null);
      reloadShifts();
    } catch (error) {
      setActionError(describeError(error));
    } finally {
      setIsBusy(false);
    }
  };

  // キャンセルを確認してから実行する関数。
  // shiftId: number キャンセルするシフトのID。
  const confirmAndCancel = async (shiftId: number): Promise<void> => {
    if (!window.confirm("このシフトをキャンセルします。よろしいですか？")) return;
    setIsBusy(true);
    try {
      await api.cancelShift(shiftId);
      setActionError(null);
      reloadShifts();
    } catch (error) {
      setActionError(describeError(error));
    } finally {
      setIsBusy(false);
    }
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
        const isEditing = editingShiftId === shift.id;
        return (
          <div key={shift.id} className="card">
            <div className="row-between">
              <strong>{formatSlotLabel(shift.slot_key)}</strong>
              <span className="badge">
                {isLocked ? "期限後" : `期限 ${formatDeadline(getSubmissionDeadline(shift.slot_key))}`}
              </span>
            </div>
            <div>
              {shift.start_time}〜{shift.end_time}
              {shift.note && <span className="muted">　備考: {shift.note}</span>}
            </div>

            {isEditing ? (
              <>
                <div className="row">
                  <div style={{ flex: 1 }}>
                    <label htmlFor={`start-${shift.id}`}>開始</label>
                    <input id={`start-${shift.id}`} type="time" value={startTime} onChange={(e) => setStartTime(e.target.value)} />
                  </div>
                  <div style={{ flex: 1 }}>
                    <label htmlFor={`end-${shift.id}`}>終了</label>
                    <input id={`end-${shift.id}`} type="time" value={endTime} onChange={(e) => setEndTime(e.target.value)} />
                  </div>
                </div>
                <label htmlFor={`note-${shift.id}`}>備考</label>
                <textarea id={`note-${shift.id}`} rows={2} value={note} onChange={(e) => setNote(e.target.value)} />
                <div className="row" style={{ marginTop: 8 }}>
                  <button type="button" disabled={isBusy} onClick={() => void saveEditing(shift.id)}>
                    保存
                  </button>
                  <button type="button" className="button-secondary" onClick={() => setEditingShiftId(null)}>
                    やめる
                  </button>
                </div>
              </>
            ) : (
              <div className="row" style={{ marginTop: 8 }}>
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

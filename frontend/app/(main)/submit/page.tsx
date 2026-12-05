"use client";

// シフト提出画面。月カレンダーから日付を押すとポップアップが開き、ランチ/ディナーの枠を選んで提出する。
// 押せるか・押せない理由はサーバー(GET /slots)が判定して返す。この画面はその結果を表示するだけで、
// 提出時にもサーバーがもう一度検証する（表示後に枠が埋まることがあるため）。

import { useCallback, useState } from "react";
import { Modal } from "@/components/Modal";
import { MonthCalendar, type CalendarCellInfo } from "@/components/MonthCalendar";
import { api, ApiError, describeError } from "@/lib/api";
import { getMonthGridDates } from "@/lib/dates";
import { formatDateLabel, formatSlotLabel } from "@/lib/format";
import { useFetch } from "@/lib/useFetch";
import { BLOCK_REASON_LABELS, buildSlotKey, DEFAULT_TIMES, SLOT_KIND_LABELS, splitSlotKey } from "@/lib/rules";
import type { Shift, SlotKind } from "@/lib/types";

const SLOT_KINDS: SlotKind[] = ["lunch", "dinner"];

// 提出の失敗の表示用の情報。満員で落ちた場合（slot_full）を、通常の失敗と区別する。
type SubmitFailure = { message: string; isFull: boolean; alternatives: string[] };

// 日付を "YYYY-MM" 形式の月キーにする関数。
// date: Date 対象の日付。
// 戻り値: string "2026-11" のような文字列。
function toMonthKey(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
}

// カレンダーに表示される月キーを、重複なしで並べる関数。前後の月の日付が見えるので、1か月とは限らない。
// monthDate: Date 表示する月の任意の日。
// 戻り値: string[] ["2026-11", "2026-12"] のような月キー。
function listVisibleMonthKeys(monthDate: Date): string[] {
  return [...new Set(getMonthGridDates(monthDate).map(toMonthKey))];
}

export default function SubmitPage() {
  // ブロック: 画面の状態（表示月・枠の一覧・選択日・選択枠・入力・結果）
  const [monthDate, setMonthDate] = useState<Date>(() => new Date());
  const [selectedDateKey, setSelectedDateKey] = useState<string | null>(null);
  const [selectedSlotKey, setSelectedSlotKey] = useState<string | null>(null);
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [startTime, setStartTime] = useState("");
  const [endTime, setEndTime] = useState("");
  const [note, setNote] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [confirmedShift, setConfirmedShift] = useState<Shift | null>(null);
  const [failure, setFailure] = useState<SubmitFailure | null>(null);

  const monthKey = toMonthKey(monthDate);

  // ブロック: カレンダーに見えている月すべての枠を、サーバーから取得する（月が変わると取得し直し、古い月の応答は捨てる）。
  // なぜ表示中の月だけにしない: 見えている前後の月の日付が押せない扱いになり、月末は提出できる枠が出なくなるため。
  const { data: slots, error: loadError, isLoading, reload: reloadSlots } = useFetch(monthKey, async () =>
    (await Promise.all(listVisibleMonthKeys(monthDate).map((key) => api.listSlots(key)))).flat(),
  );

  const slotByKey = new Map((slots ?? []).map((slot) => [slot.slot_key, slot]));

  // カレンダーのセルに出す情報を作る関数。
  // dateKey: string 日付キー。
  // 戻り値: CalendarCellInfo 押せる枠があるか、表示する行。
  const buildCellInfo = (dateKey: string): CalendarCellInfo => {
    // ブロック: ランチ・ディナーそれぞれの状態を調べる（枠の情報が無い日付は、押せない扱い）
    const lines: string[] = [];
    let hasOpenSlot = false;
    for (const slotKind of SLOT_KINDS) {
      const slot = slotByKey.get(buildSlotKey(dateKey, slotKind));
      if (!slot) continue;
      if (slot.blocked_reason === null) hasOpenSlot = true;

      // ブロック: 営業日で受付期間内の枠だけ「確定/上限」を表示する
      if (slot.blocked_reason === null || slot.blocked_reason === "full") {
        const label = slotKind === "lunch" ? "昼" : "夜";
        lines.push(`${label} ${slot.confirmed_count}/${slot.capacity}`);
      }
    }
    return { hasOpenSlot, lines };
  };

  // 月を切り替える関数。選択中の日付と枠は一度クリアする。
  // monthOffset: number -1で前の月、1で次の月。
  const changeMonth = (monthOffset: number): void => {
    setMonthDate((current) => new Date(current.getFullYear(), current.getMonth() + monthOffset, 1));
    setSelectedDateKey(null);
    setSelectedSlotKey(null);
  };

  // 枠を選んだとき、時間の初期値を入れて入力欄を開く関数。
  // slotKey: string 選んだ枠のキー。
  const selectSlot = (slotKey: string): void => {
    const { slotKind } = splitSlotKey(slotKey);
    setSelectedSlotKey(slotKey);
    setStartTime(DEFAULT_TIMES[slotKind].start);
    setEndTime(DEFAULT_TIMES[slotKind].end);
    setNote("");
    setFailure(null);
  };

  // ポップアップを閉じる関数。選んでいた枠と、失敗の表示は消す（確定の表示は画面に残す）。
  const closeDialog = useCallback((): void => {
    setIsDialogOpen(false);
    setSelectedSlotKey(null);
    setFailure(null);
  }, []);

  // 「戻る」ボタンの処理。入力欄を開いているときは枠の選択に戻り、枠の選択のときはポップアップを閉じる。
  const goBackOneStep = (): void => {
    if (selectedSlotKey) {
      setSelectedSlotKey(null);
      setFailure(null);
      return;
    }
    closeDialog();
  };

  // 提出ボタンの処理。成功したらポップアップを閉じて確定を表示し、失敗はポップアップ内に表示する。
  const submitSelectedSlot = async (): Promise<void> => {
    if (!selectedSlotKey || isSubmitting) return;
    setIsSubmitting(true);
    setFailure(null);

    try {
      // ブロック: 提出する。確定したら、枠の人数を取得し直す
      const shift = await api.createShift({
        slot_key: selectedSlotKey,
        start_time: startTime,
        end_time: endTime,
        note,
      });
      setConfirmedShift(shift);
      setSelectedSlotKey(null);
      setIsDialogOpen(false);
      reloadSlots();
    } catch (error) {
      // ブロック: 失敗の種類を区別する。満員（同時押下で落ちた）なら別日を案内し、最新の人数に更新する
      if (error instanceof ApiError && error.code === "slot_full") {
        const alternatives = Array.isArray(error.extra.alternatives) ? (error.extra.alternatives as string[]) : [];
        setFailure({ message: error.message, isFull: true, alternatives });
        reloadSlots();
      } else {
        setFailure({ message: describeError(error), isFull: false, alternatives: [] });
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <>
      <h1>シフト提出</h1>
      <p className="muted">
        日付を押すと、ランチ／ディナーの枠を選んで提出できます。空きがあれば早い者勝ちで確定します。
        グレーの日は押せません（日曜・営業しない日・受付前・期限後・満員）。
      </p>

      {/* ブロック: 確定の表示。ポップアップを閉じても見えるよう、カレンダーの上に出す */}
      {confirmedShift && (
        <div className="message message-success">
          {formatSlotLabel(confirmedShift.slot_key)} のシフトが確定しました。（確定メールが届く想定）
        </div>
      )}
      {loadError && <div className="message message-error">{loadError}</div>}

      <div className="card">
        <MonthCalendar
          monthDate={monthDate}
          selectedDateKey={selectedDateKey}
          getCellInfo={buildCellInfo}
          onSelectDate={(dateKey) => {
            setSelectedDateKey(dateKey);
            setSelectedSlotKey(null);
            setConfirmedShift(null);
            setFailure(null);
            setIsDialogOpen(true);
          }}
          onChangeMonth={changeMonth}
        />
        {isLoading && <p className="muted">読み込み中…</p>}
      </div>

      {/* ブロック: 日付を押したときのポップアップ（枠の選択と入力） */}
      {isDialogOpen && selectedDateKey && (
        <Modal title={`${formatDateLabel(selectedDateKey)} の枠`} onClose={closeDialog}>
          {/* ブロック: 失敗の表示。満員で落ちた場合は通常の失敗と色・文言を分け、別日を案内する */}
          {failure && (
            <div className={`message ${failure.isFull ? "message-full" : "message-error"}`}>
              {failure.message}
              {failure.alternatives.length > 0 && (
                <div>
                  空きのある枠:
                  <ul>
                    {failure.alternatives.map((slotKey) => (
                      <li key={slotKey}>{formatSlotLabel(slotKey)}</li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}

          {/* ブロック: 選んだ日の枠一覧（押せるかどうかはサーバーの判定） */}
          <div style={{ marginTop: 12 }}>
            {SLOT_KINDS.map((slotKind) => {
              const slotKey = buildSlotKey(selectedDateKey, slotKind);
              const slot = slotByKey.get(slotKey);
              const isOpen = slot !== undefined && slot.blocked_reason === null;
              return (
                <button
                  key={slotKey}
                  type="button"
                  className="slot-button"
                  disabled={!isOpen}
                  onClick={() => selectSlot(slotKey)}
                >
                  {SLOT_KIND_LABELS[slotKind]}
                  {slot === undefined
                    ? "枠の情報がありません"
                    : slot.blocked_reason === null
                      ? `空きあり（${slot.confirmed_count}/${slot.capacity}人）`
                      : BLOCK_REASON_LABELS[slot.blocked_reason]}
                </button>
              );
            })}
          </div>

          {/* ブロック: 選んだ枠の入力欄 */}
          {selectedSlotKey && (
            <div>
              <h3 style={{ marginBottom: 4 }}>{formatSlotLabel(selectedSlotKey)} を提出</h3>
              <div className="row">
                <div style={{ flex: 1 }}>
                  <label htmlFor="start-time">開始</label>
                  <input id="start-time" type="time" value={startTime} onChange={(e) => setStartTime(e.target.value)} />
                </div>
                <div style={{ flex: 1 }}>
                  <label htmlFor="end-time">終了</label>
                  <input id="end-time" type="time" value={endTime} onChange={(e) => setEndTime(e.target.value)} />
                </div>
              </div>
              <label htmlFor="note">備考</label>
              <textarea id="note" rows={2} value={note} onChange={(e) => setNote(e.target.value)} />
            </div>
          )}

          {/* ブロック: 下の操作ボタン。戻るは左下、提出するは右下（片手で押しやすい位置に固定する） */}
          <div className="modal-footer">
            <button type="button" className="button-secondary" onClick={goBackOneStep}>
              戻る
            </button>
            {selectedSlotKey && (
              <button type="button" disabled={isSubmitting} onClick={() => void submitSelectedSlot()}>
                {isSubmitting ? "提出中…" : "提出する"}
              </button>
            )}
          </div>
        </Modal>
      )}
    </>
  );
}

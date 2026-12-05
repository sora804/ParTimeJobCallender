"use client";

// シフト提出画面。月カレンダーから日付を押すとポップアップが開き、ランチ/ディナーの枠を選んで提出する。
// 押せるか・押せない理由はサーバー(GET /slots)が判定して返す。この画面はその結果を表示するだけで、
// 提出時にもサーバーがもう一度検証する（表示後に枠が埋まることがあるため）。

import { useCallback, useState } from "react";
import { Modal } from "@/components/Modal";
import { MonthCalendar } from "@/components/MonthCalendar";
import { ShiftTimeFields } from "@/components/ShiftTimeFields";
import { SlotChoiceList } from "@/components/submit/SlotChoiceList";
import { SubmitFailureMessage } from "@/components/submit/SubmitFailureMessage";
import { api } from "@/lib/api";
import { formatMonthKey, listVisibleMonthKeys } from "@/lib/dates";
import { formatDateLabel, formatSlotLabel } from "@/lib/format";
import { DEFAULT_TIMES, splitSlotKey } from "@/lib/rules";
import { buildCalendarCellInfo, indexSlotsByKey } from "@/lib/slotDisplay";
import { toSubmitFailure, type SubmitFailure } from "@/lib/submitFailure";
import type { Shift, ShiftTimes } from "@/lib/types";
import { useFetch } from "@/lib/useFetch";

/** 枠を選ぶ前の、入力欄の値。 */
const EMPTY_TIMES: ShiftTimes = { start_time: "", end_time: "", note: "" };

// シフト提出画面を表示するコンポーネント。
// 戻り値: JSX 月カレンダーと、日付を押したときのポップアップ（枠の選択・入力・提出）。
export default function SubmitPage() {
  // ブロック: 画面の状態（表示月・選択日・選択枠・入力・結果）
  const [monthDate, setMonthDate] = useState<Date>(() => new Date());
  const [selectedDateKey, setSelectedDateKey] = useState<string | null>(null);
  const [selectedSlotKey, setSelectedSlotKey] = useState<string | null>(null);
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [times, setTimes] = useState<ShiftTimes>(EMPTY_TIMES);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [confirmedShift, setConfirmedShift] = useState<Shift | null>(null);
  const [failure, setFailure] = useState<SubmitFailure | null>(null);

  // ブロック: カレンダーに見えている月すべての枠を、サーバーから取得する（月が変わると取得し直し、古い月の応答は捨てる）。
  // なぜ表示中の月だけにしない: 見えている前後の月の日付が押せない扱いになり、月末は提出できる枠が出なくなるため。
  const { data: slots, error: loadError, isLoading, reload: reloadSlots } = useFetch(formatMonthKey(monthDate), async () =>
    (await Promise.all(listVisibleMonthKeys(monthDate).map((monthKey) => api.listSlots(monthKey)))).flat(),
  );
  const slotByKey = indexSlotsByKey(slots ?? []);

  // 月を切り替える関数。選択中の日付と枠は一度クリアする。
  // monthOffset: number -1で前の月、1で次の月。
  const changeMonth = (monthOffset: number): void => {
    setMonthDate((current) => new Date(current.getFullYear(), current.getMonth() + monthOffset, 1));
    setSelectedDateKey(null);
    setSelectedSlotKey(null);
  };

  // 日付を選んだとき、前の結果を消してポップアップを開く関数。
  // dateKey: string 選んだ日付キー。
  const openDialogForDate = (dateKey: string): void => {
    setSelectedDateKey(dateKey);
    setSelectedSlotKey(null);
    setConfirmedShift(null);
    setFailure(null);
    setIsDialogOpen(true);
  };

  // 枠を選んだとき、時間の初期値を入れて入力欄を開く関数。
  // slotKey: string 選んだ枠のキー。
  const selectSlot = (slotKey: string): void => {
    const defaultTimes = DEFAULT_TIMES[splitSlotKey(slotKey).slotKind];
    setSelectedSlotKey(slotKey);
    setTimes({ start_time: defaultTimes.start, end_time: defaultTimes.end, note: "" });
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
    if (!selectedSlotKey) {
      closeDialog();
      return;
    }
    setSelectedSlotKey(null);
    setFailure(null);
  };

  // 提出ボタンの処理。成功したらポップアップを閉じて確定を表示し、失敗はポップアップ内に表示する。
  const submitSelectedSlot = async (): Promise<void> => {
    if (!selectedSlotKey || isSubmitting) return;
    setIsSubmitting(true);
    setFailure(null);

    try {
      // ブロック: 提出する。確定したら、枠の人数を取得し直す
      const shift = await api.createShift({ slot_key: selectedSlotKey, ...times });
      setConfirmedShift(shift);
      setSelectedSlotKey(null);
      setIsDialogOpen(false);
      reloadSlots();
    } catch (error) {
      // ブロック: 失敗を表示する。満員（同時押下で落ちた）なら、最新の人数に更新する
      const submitFailure = toSubmitFailure(error);
      setFailure(submitFailure);
      if (submitFailure.isFull) reloadSlots();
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
          getCellInfo={(dateKey) => buildCalendarCellInfo(dateKey, slotByKey)}
          onSelectDate={openDialogForDate}
          onChangeMonth={changeMonth}
        />
        {isLoading && <p className="muted">読み込み中…</p>}
      </div>

      {/* ブロック: 日付を押したときのポップアップ（枠の選択と入力） */}
      {isDialogOpen && selectedDateKey && (
        <Modal title={`${formatDateLabel(selectedDateKey)} の枠`} onClose={closeDialog}>
          {failure && <SubmitFailureMessage failure={failure} />}

          <SlotChoiceList dateKey={selectedDateKey} slotByKey={slotByKey} onSelectSlot={selectSlot} />

          {/* ブロック: 選んだ枠の入力欄 */}
          {selectedSlotKey && (
            <div>
              <h3 className="heading-tight">{formatSlotLabel(selectedSlotKey)} を提出</h3>
              <ShiftTimeFields idPrefix="submit" times={times} onChange={setTimes} />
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

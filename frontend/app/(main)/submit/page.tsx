"use client";

// シフト提出画面。月カレンダーから日付を押すとポップアップが開き、ランチ/ディナーの枠を選んで提出する。
// 押せるか・押せない理由はサーバー(GET /slots)が判定して返す。この画面はその結果を表示するだけで、
// 提出時にもサーバーがもう一度検証する（表示後に枠が埋まることがあるため）。

import { useCallback, useState } from "react";
import { MonthCalendar } from "@/components/MonthCalendar";
import { SubmitDialog } from "@/components/submit/SubmitDialog";
import { api } from "@/lib/api";
import { formatMonthKey, listVisibleMonthKeys } from "@/lib/dates";
import { formatSlotLabel } from "@/lib/format";
import { DEFAULT_TIMES, EMPTY_TIMES, splitSlotKey } from "@/lib/rules";
import { buildCalendarCellInfo, indexSlotsByKey } from "@/lib/slotDisplay";
import type { ShiftTimes } from "@/lib/types";
import { useFetch } from "@/lib/useFetch";
import { useShiftSubmission } from "@/lib/useShiftSubmission";

// シフト提出画面を表示するコンポーネント。
// 戻り値: JSX 月カレンダーと、日付を押したときのポップアップ（枠の選択・入力・提出）。
export default function SubmitPage() {
  // ブロック: 画面の状態（表示月・選択日・選択枠・入力）
  const [monthDate, setMonthDate] = useState<Date>(() => new Date());
  const [selectedDateKey, setSelectedDateKey] = useState<string | null>(null);
  const [selectedSlotKey, setSelectedSlotKey] = useState<string | null>(null);
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [times, setTimes] = useState<ShiftTimes>(EMPTY_TIMES);

  // ブロック: カレンダーに見えている月すべての枠を、サーバーから取得する（月が変わると取得し直し、古い月の応答は捨てる）。
  // なぜ表示中の月だけにしない: 見えている前後の月の日付が押せない扱いになり、月末は提出できる枠が出なくなるため。
  const { data: slots, error: loadError, isLoading, reload: reloadSlots } = useFetch(formatMonthKey(monthDate), async () =>
    (await Promise.all(listVisibleMonthKeys(monthDate).map((monthKey) => api.listSlots(monthKey)))).flat(),
  );
  const slotByKey = indexSlotsByKey(slots ?? []);

  // ブロック: 提出の状態。確定したらポップアップを閉じ、確定と満員のときは枠の人数を取得し直す
  const { isSubmitting, confirmedShift, failure, submitShift, clearFailure, clearResult } = useShiftSubmission({
    onConfirmed: () => {
      setSelectedSlotKey(null);
      setIsDialogOpen(false);
      reloadSlots();
    },
    onFull: reloadSlots,
  });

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
    clearResult();
    setIsDialogOpen(true);
  };

  // 枠を選んだとき、時間の初期値を入れて入力欄を開く関数。
  // slotKey: string 選んだ枠のキー。
  const selectSlot = (slotKey: string): void => {
    const defaultTimes = DEFAULT_TIMES[splitSlotKey(slotKey).slotKind];
    setSelectedSlotKey(slotKey);
    setTimes({ start_time: defaultTimes.start, end_time: defaultTimes.end, note: "" });
    clearFailure();
  };

  // 選んだ枠を取り消して、枠の選択に戻る関数。失敗の表示も消す。
  const clearSlot = useCallback((): void => {
    setSelectedSlotKey(null);
    clearFailure();
  }, [clearFailure]);

  // ポップアップを閉じる関数。選んでいた枠と失敗の表示は消す（確定の表示は画面に残す）。
  const closeDialog = useCallback((): void => {
    setIsDialogOpen(false);
    clearSlot();
  }, [clearSlot]);

  // 選んでいる枠を提出する関数。枠を選んでいなければ何もしない。
  const submitSelectedSlot = async (): Promise<void> => {
    if (!selectedSlotKey) return;
    await submitShift({ slot_key: selectedSlotKey, ...times });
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
        <SubmitDialog
          selection={{
            dateKey: selectedDateKey,
            slotByKey,
            slotKey: selectedSlotKey,
            onSelectSlot: selectSlot,
            onClearSlot: clearSlot,
          }}
          input={{ times, onChange: setTimes }}
          actions={{ isSubmitting, failure, onSubmit: () => void submitSelectedSlot(), onClose: closeDialog }}
        />
      )}
    </>
  );
}

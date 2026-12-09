"use client";

// 日付を押したときのポップアップ。枠の選択、時間の入力、提出のボタンを表示する。

import { Modal } from "@/components/Modal";
import { ShiftTimeFields } from "@/components/ShiftTimeFields";
import { SlotChoiceList } from "@/components/submit/SlotChoiceList";
import { SubmitFailureMessage } from "@/components/submit/SubmitFailureMessage";
import { formatDateLabel, formatSlotLabel } from "@/lib/format";
import type { SubmitFailure } from "@/lib/submitFailure";
import type { ShiftTimes, Slot } from "@/lib/types";

type SubmitDialogProps = {
  /** 選んだ日と枠、枠を選ぶ・選び直す処理。 */
  selection: {
    dateKey: string;
    slotByKey: Map<string, Slot>;
    slotKey: string | null;
    onSelectSlot: (slotKey: string) => void;
    onClearSlot: () => void;
  };
  /** 時間と備考の入力値と、変わったときの処理。 */
  input: { times: ShiftTimes; onChange: (times: ShiftTimes) => void };
  /** 提出の状態と、提出・閉じる処理。onClose は作り直されない関数を渡す。 */
  actions: { isSubmitting: boolean; failure: SubmitFailure | null; onSubmit: () => void; onClose: () => void };
};

// 提出のポップアップを表示するコンポーネント。
// props: SubmitDialogProps 選択状態、入力値、提出の状態と操作。
// 戻り値: JSX 枠の一覧、選んだ枠の入力欄、下の操作ボタン。
export function SubmitDialog({ selection, input, actions }: SubmitDialogProps) {
  const { dateKey, slotByKey, slotKey, onSelectSlot, onClearSlot } = selection;

  // 「戻る」ボタンの処理。入力欄を開いているときは枠の選択に戻り、枠の選択のときは閉じる。
  const goBackOneStep = (): void => {
    if (!slotKey) {
      actions.onClose();
      return;
    }
    onClearSlot();
  };

  return (
    <Modal title={`${formatDateLabel(dateKey)} の枠`} onClose={actions.onClose}>
      {actions.failure && <SubmitFailureMessage failure={actions.failure} />}

      <SlotChoiceList dateKey={dateKey} slotByKey={slotByKey} onSelectSlot={onSelectSlot} />

      {/* ブロック: 選んだ枠の入力欄 */}
      {slotKey && (
        <div>
          <h3 className="heading-tight">{formatSlotLabel(slotKey)} を提出</h3>
          <ShiftTimeFields idPrefix="submit" times={input.times} onChange={input.onChange} />
        </div>
      )}

      {/* ブロック: 下の操作ボタン。戻るは左下、提出するは右下（片手で押しやすい位置に固定する） */}
      <div className="modal-footer">
        <button type="button" className="button-secondary" onClick={goBackOneStep}>
          戻る
        </button>
        {slotKey && (
          <button type="button" disabled={actions.isSubmitting} onClick={actions.onSubmit}>
            {actions.isSubmitting ? "提出中…" : "提出する"}
          </button>
        )}
      </div>
    </Modal>
  );
}

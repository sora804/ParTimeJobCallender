"use client";

// 選んだ日の枠（ランチ・ディナー）のボタンの一覧。押せるかどうかはサーバーの判定をそのまま使う。

import { buildSlotKey, SLOT_KIND_LABELS, SLOT_KINDS_IN_ORDER } from "@/lib/rules";
import { describeSlotState, isOpenSlot } from "@/lib/slotDisplay";
import type { Slot } from "@/lib/types";

type SlotChoiceListProps = {
  /** 選んだ日の日付キー "YYYY-MM-DD"。 */
  dateKey: string;
  /** 枠のキー → 枠。 */
  slotByKey: Map<string, Slot>;
  /** 押せる枠を選んだときの処理。選んだ枠のキーを渡す。 */
  onSelectSlot: (slotKey: string) => void;
};

// 枠のボタンの一覧を表示するコンポーネント。
// props: SlotChoiceListProps 日付キー、枠の一覧、枠を選んだときの処理。
// 戻り値: JSX ランチ→ディナーの順のボタン。押せない枠は無効にし、理由を出す。
export function SlotChoiceList({ dateKey, slotByKey, onSelectSlot }: SlotChoiceListProps) {
  return (
    <div className="spaced-top-l">
      {SLOT_KINDS_IN_ORDER.map((slotKind) => {
        const slotKey = buildSlotKey(dateKey, slotKind);
        const slot = slotByKey.get(slotKey);
        return (
          <button
            key={slotKey}
            type="button"
            className="slot-button"
            disabled={slot === undefined || !isOpenSlot(slot)}
            onClick={() => onSelectSlot(slotKey)}
          >
            {SLOT_KIND_LABELS[slotKind]}
            {describeSlotState(slot)}
          </button>
        );
      })}
    </div>
  );
}

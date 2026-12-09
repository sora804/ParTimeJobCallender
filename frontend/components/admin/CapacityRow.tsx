"use client";

// 管理画面の人数調整タブの、枠1つ分の行。確定人数と、上限の入力欄・更新ボタン。

import { formatSlotLabel } from "@/lib/format";
import { SLOT_KIND_LABELS } from "@/lib/rules";
import type { Slot } from "@/lib/types";

/** 上限人数として入力できる最小の値。0 にすると、その枠は受け付けない。 */
const MIN_CAPACITY = 0;

type CapacityRowProps = {
  /** 表示する枠。 */
  slot: Slot;
  /** 入力途中の値と、変わったときの処理。未入力なら value は undefined。 */
  draft: { value: string | undefined; onChange: (value: string) => void };
  /** 操作中かと、「更新」を押したときの処理。 */
  actions: { isBusy: boolean; onUpdate: () => void };
};

// 入力途中の値が、今の上限人数から変わっているか判定する関数。
// draft: string | undefined 入力途中の値。未入力なら undefined。
// slot: Slot 枠。
// 戻り値: boolean 送る価値のある変更があれば true。
export function isCapacityChanged(draft: string | undefined, slot: Slot): boolean {
  if (draft === undefined || draft === "") return false;
  return Number(draft) !== slot.capacity;
}

// 枠1つ分の行を表示するコンポーネント。
// props: CapacityRowProps 枠、入力途中の値、操作。
// 戻り値: JSX 枠の種類と確定人数、上限の入力欄と更新ボタン。
export function CapacityRow({ slot, draft, actions }: CapacityRowProps) {
  const slotLabel = formatSlotLabel(slot.slot_key);

  return (
    <div className="row-between spaced-top-s">
      <span>
        {SLOT_KIND_LABELS[slot.kind]}（確定 {slot.confirmed_count}人）
      </span>
      <span className="row">
        <input
          type="number"
          min={MIN_CAPACITY}
          aria-label={`${slotLabel}の上限人数`}
          className="capacity-input"
          value={draft.value ?? String(slot.capacity)}
          onChange={(event) => draft.onChange(event.target.value)}
        />
        <button
          type="button"
          disabled={!isCapacityChanged(draft.value, slot) || actions.isBusy}
          aria-label={`${slotLabel}の上限人数を更新`}
          onClick={actions.onUpdate}
        >
          更新
        </button>
      </span>
    </div>
  );
}

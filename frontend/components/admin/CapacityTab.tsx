"use client";

// 管理画面の、枠の人数調整タブ。確定済み人数未満にはできない（サーバーが拒否する）。

import { useState } from "react";
import { api } from "@/lib/api";
import { formatMonthKey, listDateKeysFrom, parseDateKey } from "@/lib/dates";
import { formatDateLabel, formatSlotLabel } from "@/lib/format";
import { buildSlotKey, SLOT_KIND_LABELS, SLOT_KINDS_IN_ORDER } from "@/lib/rules";
import { indexSlotsByKey, isBusinessDaySlot } from "@/lib/slotDisplay";
import type { Slot } from "@/lib/types";
import { useApiAction, type ReportError } from "@/lib/useApiAction";
import { useFetch } from "@/lib/useFetch";

/** 人数調整で表示する、今日からの日数（2週間）。 */
const CAPACITY_VIEW_DAYS = 14;
/** 上限人数として入力できる最小の値。0 にすると、その枠は受け付けない。 */
const MIN_CAPACITY = 0;

// 日付キーの一覧から、含まれる月キーを重複なしで並べる関数。
// dateKeys: string[] 日付キーの一覧。
// 戻り値: string[] 月キーの一覧。
function listMonthKeysOf(dateKeys: string[]): string[] {
  return [...new Set(dateKeys.map((dateKey) => formatMonthKey(parseDateKey(dateKey))))];
}

// 入力途中の値が、今の上限人数から変わっているか判定する関数。
// draft: string | undefined 入力途中の値。未入力なら undefined。
// slot: Slot 枠。
// 戻り値: boolean 送る価値のある変更があれば true。
function isCapacityChanged(draft: string | undefined, slot: Slot): boolean {
  if (draft === undefined || draft === "") return false;
  return Number(draft) !== slot.capacity;
}

// 枠の人数調整タブを表示するコンポーネント。
// props: { onError: ReportError } 失敗を親に伝える関数。
// 戻り値: JSX 今日から2週間分の枠と、上限の入力欄・更新ボタン。
export function CapacityTab({ onError }: { onError: ReportError }) {
  // ブロック: 表示範囲（今日から2週間）の枠を、月ごとに取得して1つにまとめる
  const dateKeys = listDateKeysFrom(new Date(), CAPACITY_VIEW_DAYS);
  const monthKeys = listMonthKeysOf(dateKeys);
  const {
    data: slots,
    error: loadError,
    reload: reloadSlots,
  } = useFetch(monthKeys.join(","), async () => (await Promise.all(monthKeys.map((month) => api.listSlots(month)))).flat());
  const { isBusy, runAction } = useApiAction(onError);

  // 入力途中の上限人数（枠のキー → 入力値）。「更新」を押すまではサーバーには送らない。
  const [capacityDrafts, setCapacityDrafts] = useState<Record<string, string>>({});

  // 上限人数を更新する関数。成功したら、その枠の入力途中の値を消して取得し直す。
  // slotKey: string 枠のキー。
  const updateCapacity = async (slotKey: string): Promise<void> => {
    await runAction(async () => {
      await api.updateCapacity(slotKey, Number(capacityDrafts[slotKey]));
      setCapacityDrafts((current) => Object.fromEntries(Object.entries(current).filter(([key]) => key !== slotKey)));
      reloadSlots();
    });
  };

  // ブロック: 表示範囲の日付のうち、日曜と営業しない日は出さない（ランチの枠の状態で判断する）
  const slotByKey = indexSlotsByKey(slots ?? []);
  const visibleDateKeys = dateKeys.filter((dateKey) => {
    const lunch = slotByKey.get(buildSlotKey(dateKey, "lunch"));
    return lunch !== undefined && isBusinessDaySlot(lunch);
  });

  return (
    <>
      <p className="muted">日曜と営業しない日は表示しません。確定済みの人数未満にはできません。</p>
      {loadError && <div className="message message-error">{loadError}</div>}
      {slots === null && !loadError && <p>読み込み中…</p>}
      {visibleDateKeys.map((dateKey) => (
        <div key={dateKey} className="card">
          <strong>{formatDateLabel(dateKey)}</strong>
          {SLOT_KINDS_IN_ORDER.map((slotKind) => {
            const slotKey = buildSlotKey(dateKey, slotKind);
            const slot = slotByKey.get(slotKey);
            if (!slot) return null;
            const draft = capacityDrafts[slotKey];
            return (
              <div key={slotKey} className="row-between spaced-top-s">
                <span>
                  {SLOT_KIND_LABELS[slotKind]}（確定 {slot.confirmed_count}人）
                </span>
                <span className="row">
                  <input
                    type="number"
                    min={MIN_CAPACITY}
                    aria-label={`${formatSlotLabel(slotKey)}の上限人数`}
                    className="capacity-input"
                    value={draft ?? String(slot.capacity)}
                    onChange={(event) => setCapacityDrafts((current) => ({ ...current, [slotKey]: event.target.value }))}
                  />
                  <button
                    type="button"
                    disabled={!isCapacityChanged(draft, slot) || isBusy}
                    aria-label={`${formatSlotLabel(slotKey)}の上限人数を更新`}
                    onClick={() => void updateCapacity(slotKey)}
                  >
                    更新
                  </button>
                </span>
              </div>
            );
          })}
        </div>
      ))}
    </>
  );
}

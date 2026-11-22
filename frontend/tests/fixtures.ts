// テスト用のデータの作り方。バックエンドの応答（lib/types.ts）と同じ形にする。

import { addDays, formatDateKey, parseDateKey } from "@/lib/dates";
import type { BlockReason, ClosedDay, Role, Shift, Slot, SlotKind, User } from "@/lib/types";

export const WORKER_USER: User = { email: "tanaka.taro@gmail.com", name: "田中 太郎", role: "worker", active: true };
export const MANAGER_USER: User = { email: "tencho.hanako@gmail.com", name: "店長 花子", role: "manager", active: true };

// 役割に応じたログイン中の利用者を返す関数。
// role: Role 役割。
// 戻り値: User その役割のテスト用利用者。
export function userFor(role: Role): User {
  return role === "manager" ? MANAGER_USER : WORKER_USER;
}

// シフトを作る関数。
// overrides: Partial<Shift> 上書きする項目。
// 戻り値: Shift テスト用のシフト。
export function makeShift(overrides: Partial<Shift> = {}): Shift {
  return {
    id: 1,
    user_email: WORKER_USER.email,
    user_name: WORKER_USER.name,
    slot_key: "2026-11-27-lunch",
    start_time: "11:00",
    end_time: "15:00",
    note: "",
    ...overrides,
  };
}

// 月の枠の一覧を作る関数。既定ではすべて「押せる・確定0人・上限3人」にし、枠ごとに上書きする。
// month: string "YYYY-MM"。
// overrides: Record<string, Partial<Slot>> 枠のキー → 上書きする項目。
// 戻り値: Slot[] その月の全日 × ランチ・ディナーの枠。
export function makeMonthSlots(month: string, overrides: Record<string, Partial<Slot>> = {}): Slot[] {
  // ブロック: 月の日数を求める
  const [year, monthNumber] = month.split("-").map(Number);
  const dayCount = new Date(year, monthNumber, 0).getDate();
  const first = parseDateKey(`${month}-01`);

  // ブロック: 全日 × 2枠を作り、日曜は「押せない」にする
  const slots: Slot[] = [];
  for (let offset = 0; offset < dayCount; offset += 1) {
    const date = addDays(first, offset);
    const dateKey = formatDateKey(date);
    for (const kind of ["lunch", "dinner"] as SlotKind[]) {
      const slotKey = `${dateKey}-${kind}`;
      const blocked: BlockReason | null = date.getDay() === 0 ? "sunday" : null;
      slots.push({
        slot_key: slotKey,
        date: dateKey,
        kind,
        capacity: 3,
        confirmed_count: 0,
        blocked_reason: blocked,
        ...overrides[slotKey],
      });
    }
  }
  return slots;
}

export const NO_CLOSED_DAYS: ClosedDay[] = [];

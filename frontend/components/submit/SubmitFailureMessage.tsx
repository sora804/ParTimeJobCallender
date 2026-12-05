"use client";

// シフト提出の失敗の表示。満員で落ちた場合は通常の失敗と色・文言を分け、別の空き枠を案内する。

import { formatSlotLabel } from "@/lib/format";
import type { SubmitFailure } from "@/lib/submitFailure";

// 提出の失敗を表示するコンポーネント。
// props: { failure: SubmitFailure } 表示する失敗。
// 戻り値: JSX 失敗の説明と、空きのある枠の一覧（あれば）。
export function SubmitFailureMessage({ failure }: { failure: SubmitFailure }) {
  return (
    <div className={`message ${failure.isFull ? "message-full" : "message-error"}`}>
      {failure.message}
      {/* ブロック: 案内できる別の空き枠があれば並べる */}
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
  );
}

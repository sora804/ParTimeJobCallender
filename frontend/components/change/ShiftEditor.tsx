"use client";

// 変更画面の、編集中の入力欄と「保存」「やめる」。

import { ShiftTimeFields } from "@/components/ShiftTimeFields";
import type { ShiftTimes } from "@/lib/types";

type ShiftEditorProps = {
  /** 入力欄の id の頭に付ける文字列。 */
  idPrefix: string;
  /** 今の入力値と、変わったときの処理。 */
  input: { times: ShiftTimes; onChange: (times: ShiftTimes) => void };
  /** 保存中かと、ボタンの処理。 */
  actions: { isBusy: boolean; onSave: () => void; onStop: () => void };
};

// 編集欄を表示するコンポーネント。
// props: ShiftEditorProps id の頭の文字列、入力値、ボタンの処理。
// 戻り値: JSX 時間と備考の入力欄と、2つのボタン。
export function ShiftEditor({ idPrefix, input, actions }: ShiftEditorProps) {
  return (
    <>
      <ShiftTimeFields idPrefix={idPrefix} times={input.times} onChange={input.onChange} />
      <div className="row spaced-top-m">
        <button type="button" disabled={actions.isBusy} onClick={actions.onSave}>
          保存
        </button>
        <button type="button" className="button-secondary" onClick={actions.onStop}>
          やめる
        </button>
      </div>
    </>
  );
}

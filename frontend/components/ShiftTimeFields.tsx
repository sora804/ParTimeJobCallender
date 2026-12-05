"use client";

// シフトの時間（開始・終了）と備考の入力欄。
// なぜ共通化: 提出画面と変更画面で同じ入力欄を使うため。並びや入力の種類を1か所でそろえる。

import type { ShiftTimes } from "@/lib/types";

/** 備考の入力欄の行数。短いひとことを書く想定。 */
const NOTE_ROWS = 2;

type ShiftTimeFieldsProps = {
  /** 入力欄の id の頭に付ける文字列。同じ画面に複数あっても、ラベルと入力欄を正しく結び付けるため。 */
  idPrefix: string;
  /** 今の入力値。 */
  times: ShiftTimes;
  /** 入力が変わったときの処理。変わった後の値をまとめて渡す。 */
  onChange: (times: ShiftTimes) => void;
};

// 開始・終了・備考の入力欄を表示するコンポーネント。
// props: ShiftTimeFieldsProps id の頭に付ける文字列、今の入力値、入力が変わったときの処理。
// 戻り値: JSX 開始・終了を横並び、その下に備考を並べた入力欄。
export function ShiftTimeFields({ idPrefix, times, onChange }: ShiftTimeFieldsProps) {
  const startId = `${idPrefix}-start`;
  const endId = `${idPrefix}-end`;
  const noteId = `${idPrefix}-note`;

  return (
    <>
      {/* ブロック: 開始と終了は横に並べる */}
      <div className="row">
        <div className="fill-width">
          <label htmlFor={startId}>開始</label>
          <input
            id={startId}
            type="time"
            value={times.start_time}
            onChange={(event) => onChange({ ...times, start_time: event.target.value })}
          />
        </div>
        <div className="fill-width">
          <label htmlFor={endId}>終了</label>
          <input
            id={endId}
            type="time"
            value={times.end_time}
            onChange={(event) => onChange({ ...times, end_time: event.target.value })}
          />
        </div>
      </div>

      {/* ブロック: 備考 */}
      <label htmlFor={noteId}>備考</label>
      <textarea
        id={noteId}
        rows={NOTE_ROWS}
        value={times.note}
        onChange={(event) => onChange({ ...times, note: event.target.value })}
      />
    </>
  );
}

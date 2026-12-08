"use client";

// 変更画面の、「シフト変更」「キャンセル」のボタン。

type ShiftActionsProps = {
  /** 期限後か操作中で、押せないか。 */
  isDisabled: boolean;
  /** 「シフト変更」を押したときの処理。 */
  onEdit: () => void;
  /** 「キャンセル」を押したときの処理。 */
  onCancel: () => void;
};

// 変更・キャンセルのボタンを表示するコンポーネント。
// props: ShiftActionsProps 押せないか、各ボタンの処理。
// 戻り値: JSX 2つのボタン。
export function ShiftActions({ isDisabled, onEdit, onCancel }: ShiftActionsProps) {
  return (
    <div className="row spaced-top-m">
      <button type="button" disabled={isDisabled} onClick={onEdit}>
        シフト変更
      </button>
      <button type="button" className="button-danger" disabled={isDisabled} onClick={onCancel}>
        キャンセル
      </button>
    </div>
  );
}

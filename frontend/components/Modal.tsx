"use client";

// ポップアップ（モーダル）。画面の上に重ねて表示し、背景の操作を止める。
// なぜ <dialog> を使わず自作: 使うのは「重ねて表示」「閉じる」だけで、jsdom（単体テスト）では <dialog> の showModal が使えないため。
// 閉じ方は3つ: 閉じるボタン、背景を押す、Escキー。スマホで押し間違えても元の画面に戻れるようにする。

import { useEffect, type ReactNode } from "react";

type ModalProps = {
  /** ポップアップの見出し。スクリーンリーダーにも読ませる。 */
  title: string;
  /** 閉じる操作が行われたときの処理。 */
  onClose: () => void;
  /** ポップアップの中身。 */
  children: ReactNode;
};

// ポップアップを表示するコンポーネント。表示したい間だけ描画する（親が条件で出し分ける）。
// props: ModalProps 見出し、閉じる処理、中身。
// 戻り値: JSX 背景つきのポップアップ。
export function Modal({ title, onClose, children }: ModalProps) {
  // ブロック: Escキーで閉じる
  useEffect(() => {
    // Escキーが押されたら閉じる関数。
    // event: KeyboardEvent 押されたキーの情報。
    const closeOnEscape = (event: KeyboardEvent): void => {
      if (event.key === "Escape") onClose();
    };
    document.addEventListener("keydown", closeOnEscape);
    return () => document.removeEventListener("keydown", closeOnEscape);
  }, [onClose]);

  // ブロック: 表示中は背景のスクロールを止める（閉じたら元に戻す）
  useEffect(() => {
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previousOverflow;
    };
  }, []);

  return (
    // 背景（押すと閉じる）。中身を押したときは閉じないよう、中身側で伝播を止める
    <div className="modal-backdrop" data-testid="modal-backdrop" onClick={onClose}>
      <div
        className="modal-panel"
        role="dialog"
        aria-modal="true"
        aria-label={title}
        onClick={(event) => event.stopPropagation()}
      >
        <div className="row-between">
          <h2 className="heading-flush">{title}</h2>
          <button type="button" className="button-secondary" onClick={onClose}>
            閉じる
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

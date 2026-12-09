// @vitest-environment jsdom
// 提出のポップアップのテスト。

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { EMPTY_TIMES } from "@/lib/rules";
import { SubmitDialog } from "./SubmitDialog";

afterEach(cleanup);

// ポップアップを描画する関数。
// state: { slotKey: string | null; isSubmitting: boolean } 選んでいる枠と、送信中か。
// 戻り値: 呼ばれた処理の記録。
function renderDialog(state: { slotKey: string | null; isSubmitting: boolean }) {
  const handlers = { onClearSlot: vi.fn(), onClose: vi.fn(), onSubmit: vi.fn() };
  render(
    <SubmitDialog
      selection={{
        dateKey: "2026-11-27",
        slotByKey: new Map(),
        slotKey: state.slotKey,
        onSelectSlot: vi.fn(),
        onClearSlot: handlers.onClearSlot,
      }}
      input={{ times: EMPTY_TIMES, onChange: vi.fn() }}
      actions={{ isSubmitting: state.isSubmitting, failure: null, onSubmit: handlers.onSubmit, onClose: handlers.onClose }}
    />,
  );
  return handlers;
}

describe("SubmitDialog", () => {
  it("枠を選ぶ前の「戻る」は閉じる。提出ボタンは出さない", () => {
    const handlers = renderDialog({ slotKey: null, isSubmitting: false });
    expect(screen.queryByRole("button", { name: "提出する" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "戻る" }));
    expect(handlers.onClose).toHaveBeenCalledTimes(1);
    expect(handlers.onClearSlot).not.toHaveBeenCalled();
  });

  it("枠を選んだ後の「戻る」は枠の選択に戻り、「提出する」は提出する", () => {
    const handlers = renderDialog({ slotKey: "2026-11-27-lunch", isSubmitting: false });
    fireEvent.click(screen.getByRole("button", { name: "提出する" }));
    fireEvent.click(screen.getByRole("button", { name: "戻る" }));
    expect(handlers.onSubmit).toHaveBeenCalledTimes(1);
    expect(handlers.onClearSlot).toHaveBeenCalledTimes(1);
    expect(handlers.onClose).not.toHaveBeenCalled();
  });

  it("送信中は、提出できない", () => {
    const handlers = renderDialog({ slotKey: "2026-11-27-lunch", isSubmitting: true });
    fireEvent.click(screen.getByRole("button", { name: "提出中…" }));
    expect(handlers.onSubmit).not.toHaveBeenCalled();
  });
});

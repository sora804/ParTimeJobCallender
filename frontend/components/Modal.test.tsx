// @vitest-environment jsdom
// ポップアップ部品のテスト。

import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { Modal } from "./Modal";

describe("Modal", () => {
  it("見出しと中身を、dialog として表示する", () => {
    render(
      <Modal title="見出し" onClose={vi.fn()}>
        <p>中身</p>
      </Modal>,
    );
    const dialog = screen.getByRole("dialog");
    expect(dialog.getAttribute("aria-modal")).toBe("true");
    expect(dialog.getAttribute("aria-label")).toBe("見出し");
    expect(screen.getByText("中身")).toBeTruthy();
  });

  it("閉じるボタン、Escキー、背景で onClose を呼ぶ", () => {
    const onClose = vi.fn();
    render(
      <Modal title="見出し" onClose={onClose}>
        <p>中身</p>
      </Modal>,
    );
    fireEvent.click(screen.getByRole("button", { name: "閉じる" }));
    fireEvent.keyDown(document, { key: "Escape" });
    fireEvent.click(screen.getByTestId("modal-backdrop"));
    expect(onClose).toHaveBeenCalledTimes(3);
  });

  it("Esc以外のキーと、中身を押したときは閉じない", () => {
    const onClose = vi.fn();
    render(
      <Modal title="見出し" onClose={onClose}>
        <p>中身</p>
      </Modal>,
    );
    fireEvent.keyDown(document, { key: "Enter" });
    fireEvent.click(screen.getByText("中身"));
    expect(onClose).not.toHaveBeenCalled();
  });

  it("消えたら、背景のスクロール停止を元に戻し、Escの監視もやめる", () => {
    const onClose = vi.fn();
    const { unmount } = render(
      <Modal title="見出し" onClose={onClose}>
        <p>中身</p>
      </Modal>,
    );
    expect(document.body.style.overflow).toBe("hidden");

    unmount();
    fireEvent.keyDown(document, { key: "Escape" });

    expect(document.body.style.overflow).not.toBe("hidden");
    expect(onClose).not.toHaveBeenCalled();
  });
});

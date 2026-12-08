// @vitest-environment jsdom
// 管理画面のシフトタブの部品（手動追加フォーム・一覧）のテスト。

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { MANAGER_USER, WORKER_USER, makeShift } from "@/tests/fixtures";
import { ConfirmedShiftList } from "./ConfirmedShiftList";
import { ManualShiftForm } from "./ManualShiftForm";

afterEach(cleanup);

describe("ManualShiftForm", () => {
  it("選んだ利用者・日付・枠を渡す", () => {
    const onAdd = vi.fn();
    render(<ManualShiftForm users={[WORKER_USER, MANAGER_USER]} isBusy={false} onAdd={onAdd} />);
    fireEvent.change(screen.getByLabelText("利用者"), { target: { value: MANAGER_USER.email } });
    fireEvent.change(screen.getByLabelText("日付"), { target: { value: "2026-11-27" } });
    fireEvent.change(screen.getByLabelText("枠"), { target: { value: "dinner" } });
    fireEvent.click(screen.getByRole("button", { name: "追加する" }));
    expect(onAdd).toHaveBeenCalledWith({ userEmail: MANAGER_USER.email, dateKey: "2026-11-27", slotKind: "dinner" });
  });

  it("利用者がいないと、追加できない", () => {
    const onAdd = vi.fn();
    render(<ManualShiftForm users={[]} isBusy={false} onAdd={onAdd} />);
    fireEvent.click(screen.getByRole("button", { name: "追加する" }));
    expect(onAdd).not.toHaveBeenCalled();
  });
});

describe("ConfirmedShiftList", () => {
  it("取消を押すと、そのシフトを渡す", () => {
    const shift = makeShift();
    const onCancel = vi.fn();
    render(<ConfirmedShiftList shifts={[shift]} onCancel={onCancel} />);
    fireEvent.click(screen.getByRole("button", { name: "取消" }));
    expect(onCancel).toHaveBeenCalledWith(shift);
  });

  it("シフトが無ければ、取消ボタンを出さない", () => {
    render(<ConfirmedShiftList shifts={[]} onCancel={vi.fn()} />);
    expect(screen.queryByRole("button", { name: "取消" })).toBeNull();
  });
});

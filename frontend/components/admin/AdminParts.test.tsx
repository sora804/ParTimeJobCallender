// @vitest-environment jsdom
// 管理画面の部品（利用者・営業しない日の追加フォームと一覧、人数調整の行）のテスト。

import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { MANAGER_USER, WORKER_USER, makeMonthSlots } from "@/tests/fixtures";
import { CapacityRow, isCapacityChanged } from "./CapacityRow";
import { ClosedDayAddForm } from "./ClosedDayAddForm";
import { ClosedDayList } from "./ClosedDayList";
import { RegisteredUserList } from "./RegisteredUserList";
import { UserAddForm } from "./UserAddForm";

afterEach(cleanup);

const SLOT = makeMonthSlots("2026-11")[0];

// 利用者の追加フォームに入力する関数。
function fillUserForm(): void {
  fireEvent.change(screen.getByLabelText("メールアドレス（@gmail.com）"), { target: { value: "x@gmail.com" } });
  fireEvent.change(screen.getByLabelText("名前"), { target: { value: "X" } });
  fireEvent.change(screen.getByLabelText("ロール"), { target: { value: "manager" } });
}

describe("UserAddForm", () => {
  it("入力した内容を渡し、成功したらメールと名前を空にする", async () => {
    const onAdd = vi.fn().mockResolvedValue(true);
    render(<UserAddForm isBusy={false} onAdd={onAdd} />);
    fillUserForm();
    fireEvent.click(screen.getByRole("button", { name: "追加する" }));
    expect(onAdd).toHaveBeenCalledWith({ email: "x@gmail.com", name: "X", role: "manager" });
    await waitFor(() => expect((screen.getByLabelText("名前") as HTMLInputElement).value).toBe(""));
  });

  it("失敗したら、入力を残す", async () => {
    const onAdd = vi.fn().mockResolvedValue(false);
    render(<UserAddForm isBusy={false} onAdd={onAdd} />);
    fillUserForm();
    fireEvent.click(screen.getByRole("button", { name: "追加する" }));
    await waitFor(() => expect(onAdd).toHaveBeenCalled());
    expect((screen.getByLabelText("名前") as HTMLInputElement).value).toBe("X");
  });
});

describe("RegisteredUserList", () => {
  it("バイトは削除でき、店長・管理人の削除ボタンは無効", () => {
    const onRemove = vi.fn();
    render(<RegisteredUserList users={[WORKER_USER, MANAGER_USER]} onRemove={onRemove} />);
    const [workerButton, managerButton] = screen.getAllByRole("button", { name: "削除" }) as HTMLButtonElement[];
    fireEvent.click(workerButton);
    expect(onRemove).toHaveBeenCalledWith(WORKER_USER.email);
    expect(managerButton.disabled).toBe(true);
  });
});

describe("ClosedDayAddForm", () => {
  it("成功したら入力欄を空にする", async () => {
    const onAdd = vi.fn().mockResolvedValue(true);
    render(<ClosedDayAddForm isBusy={false} onAdd={onAdd} />);
    fireEvent.change(screen.getByLabelText("日付"), { target: { value: "2026-12-01" } });
    fireEvent.click(screen.getByRole("button", { name: "追加する" }));
    expect(onAdd).toHaveBeenCalledWith({ date: "2026-12-01", reason: "" });
    await waitFor(() => expect((screen.getByLabelText("日付") as HTMLInputElement).value).toBe(""));
  });

  it("操作中は追加できない", () => {
    const onAdd = vi.fn();
    render(<ClosedDayAddForm isBusy onAdd={onAdd} />);
    fireEvent.click(screen.getByRole("button", { name: "追加する" }));
    expect(onAdd).not.toHaveBeenCalled();
  });
});

describe("ClosedDayList", () => {
  it("削除を押すと、その日付を渡す。空なら何も出さない", () => {
    const onRemove = vi.fn();
    const { rerender } = render(<ClosedDayList closedDays={[{ date: "2026-11-27", reason: "臨時休業" }]} onRemove={onRemove} />);
    fireEvent.click(screen.getByRole("button", { name: "削除" }));
    expect(onRemove).toHaveBeenCalledWith("2026-11-27");
    rerender(<ClosedDayList closedDays={[]} onRemove={onRemove} />);
    expect(screen.queryByRole("button", { name: "削除" })).toBeNull();
  });
});

describe("isCapacityChanged", () => {
  it("未入力・空・同じ値は変更なし、違う値は変更あり", () => {
    expect(isCapacityChanged(undefined, SLOT)).toBe(false);
    expect(isCapacityChanged("", SLOT)).toBe(false);
    expect(isCapacityChanged(String(SLOT.capacity), SLOT)).toBe(false);
    expect(isCapacityChanged("5", SLOT)).toBe(true);
  });
});

describe("CapacityRow", () => {
  it("変更があれば「更新」を押せ、押すと処理を呼ぶ", () => {
    const onUpdate = vi.fn();
    render(<CapacityRow slot={SLOT} draft={{ value: "5", onChange: vi.fn() }} actions={{ isBusy: false, onUpdate }} />);
    fireEvent.click(screen.getByRole("button", { name: /を更新$/ }));
    expect(onUpdate).toHaveBeenCalledTimes(1);
  });

  it("変更が無ければ「更新」を押せない", () => {
    const onUpdate = vi.fn();
    render(<CapacityRow slot={SLOT} draft={{ value: undefined, onChange: vi.fn() }} actions={{ isBusy: false, onUpdate }} />);
    fireEvent.click(screen.getByRole("button", { name: /を更新$/ }));
    expect(onUpdate).not.toHaveBeenCalled();
  });
});

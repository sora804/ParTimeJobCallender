// @vitest-environment jsdom
// 変更画面の部品（カード・編集欄・ボタン）のテスト。

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { EMPTY_TIMES } from "@/lib/rules";
import { makeShift } from "@/tests/fixtures";
import { ShiftActions } from "./ShiftActions";
import { ShiftCard } from "./ShiftCard";
import { ShiftEditor } from "./ShiftEditor";

afterEach(cleanup);

describe("ShiftCard", () => {
  it("枠・時間・備考・期限と、子の操作を表示する", () => {
    render(
      <ShiftCard shift={makeShift({ note: "メモ" })} isLocked={false}>
        操作
      </ShiftCard>,
    );
    expect(screen.getByText("11/27(金) ランチ")).toBeTruthy();
    expect(screen.getByText("期限 11/27 00:00")).toBeTruthy();
    expect(screen.getByText("備考: メモ", { exact: false })).toBeTruthy();
    expect(screen.getByText("操作", { exact: false })).toBeTruthy();
  });

  it("期限後は「期限後」と出し、備考が無ければ出さない", () => {
    render(
      <ShiftCard shift={makeShift()} isLocked>
        操作
      </ShiftCard>,
    );
    expect(screen.getByText("期限後")).toBeTruthy();
    expect(screen.queryByText("備考:", { exact: false })).toBeNull();
  });
});

describe("ShiftEditor", () => {
  it("保存・やめるを押すと、それぞれの処理を呼ぶ", () => {
    const actions = { isBusy: false, onSave: vi.fn(), onStop: vi.fn() };
    render(<ShiftEditor idPrefix="t" input={{ times: EMPTY_TIMES, onChange: vi.fn() }} actions={actions} />);
    fireEvent.click(screen.getByRole("button", { name: "保存" }));
    fireEvent.click(screen.getByRole("button", { name: "やめる" }));
    expect(actions.onSave).toHaveBeenCalledTimes(1);
    expect(actions.onStop).toHaveBeenCalledTimes(1);
  });

  it("保存中は、保存を押せない", () => {
    const actions = { isBusy: true, onSave: vi.fn(), onStop: vi.fn() };
    render(<ShiftEditor idPrefix="t" input={{ times: EMPTY_TIMES, onChange: vi.fn() }} actions={actions} />);
    fireEvent.click(screen.getByRole("button", { name: "保存" }));
    expect(actions.onSave).not.toHaveBeenCalled();
  });
});

describe("ShiftActions", () => {
  it("押すと、それぞれの処理を呼ぶ", () => {
    const onEdit = vi.fn();
    const onCancel = vi.fn();
    render(<ShiftActions isDisabled={false} onEdit={onEdit} onCancel={onCancel} />);
    fireEvent.click(screen.getByRole("button", { name: "シフト変更" }));
    fireEvent.click(screen.getByRole("button", { name: "キャンセル" }));
    expect(onEdit).toHaveBeenCalledTimes(1);
    expect(onCancel).toHaveBeenCalledTimes(1);
  });

  it("無効のときは、どちらも呼ばない", () => {
    const onEdit = vi.fn();
    const onCancel = vi.fn();
    render(<ShiftActions isDisabled onEdit={onEdit} onCancel={onCancel} />);
    fireEvent.click(screen.getByRole("button", { name: "シフト変更" }));
    fireEvent.click(screen.getByRole("button", { name: "キャンセル" }));
    expect(onEdit).not.toHaveBeenCalled();
    expect(onCancel).not.toHaveBeenCalled();
  });
});

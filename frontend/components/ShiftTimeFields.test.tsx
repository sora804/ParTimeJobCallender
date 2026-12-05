// @vitest-environment jsdom
// 時間と備考の入力欄のテスト。

import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { ShiftTimeFields } from "./ShiftTimeFields";

const TIMES = { start_time: "11:00", end_time: "15:00", note: "メモ" };

describe("ShiftTimeFields", () => {
  it("今の入力値を、開始・終了・備考の欄に表示する", () => {
    render(<ShiftTimeFields idPrefix="test" times={TIMES} onChange={vi.fn()} />);
    expect((screen.getByLabelText("開始") as HTMLInputElement).value).toBe("11:00");
    expect((screen.getByLabelText("終了") as HTMLInputElement).value).toBe("15:00");
    expect((screen.getByLabelText("備考") as HTMLTextAreaElement).value).toBe("メモ");
  });

  it("1つの欄を変えると、他の欄はそのままの値で onChange に渡す", () => {
    const onChange = vi.fn();
    render(<ShiftTimeFields idPrefix="test" times={TIMES} onChange={onChange} />);

    fireEvent.change(screen.getByLabelText("終了"), { target: { value: "14:00" } });
    fireEvent.change(screen.getByLabelText("備考"), { target: { value: "" } });

    expect(onChange).toHaveBeenNthCalledWith(1, { ...TIMES, end_time: "14:00" });
    expect(onChange).toHaveBeenNthCalledWith(2, { ...TIMES, note: "" });
  });

  it("idPrefix が違えば、同じ画面に2つあってもラベルと入力欄が正しく結び付く", () => {
    render(
      <>
        <ShiftTimeFields idPrefix="first" times={TIMES} onChange={vi.fn()} />
        <ShiftTimeFields idPrefix="second" times={{ ...TIMES, start_time: "17:00" }} onChange={vi.fn()} />
      </>,
    );
    const startInputs = screen.getAllByLabelText("開始") as HTMLInputElement[];
    expect(startInputs.map((input) => input.value)).toEqual(["11:00", "17:00"]);
  });
});

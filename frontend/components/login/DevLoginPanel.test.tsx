// @vitest-environment jsdom
// 開発用ログインの欄のテスト。

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DevLoginPanel } from "./DevLoginPanel";

afterEach(cleanup);

describe("DevLoginPanel", () => {
  it("押した利用者のメールを渡す", () => {
    const onLogin = vi.fn();
    render(<DevLoginPanel isDisabled={false} onLogin={onLogin} />);
    fireEvent.click(screen.getByRole("button", { name: "店長・管理人としてログイン" }));
    expect(onLogin).toHaveBeenCalledWith("tencho.hanako@gmail.com");
  });

  it("無効のときは、ログインしない", () => {
    const onLogin = vi.fn();
    render(<DevLoginPanel isDisabled onLogin={onLogin} />);
    fireEvent.click(screen.getByRole("button", { name: "バイトとしてログイン" }));
    expect(onLogin).not.toHaveBeenCalled();
  });
});

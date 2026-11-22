// @vitest-environment jsdom
// 「Googleでログイン」ボタンのテスト。Google側の部品（window.google）は偽物に差し替える。

import { render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GoogleLoginButton } from "./GoogleLoginButton";

type InitializeOptions = { client_id: string; callback: (response: { credential: string }) => void };

// 偽のGoogle部品を window に入れる関数。
// 戻り値: initialize と renderButton の呼び出し記録。
function installFakeGoogle() {
  const initialize = vi.fn<(options: InitializeOptions) => void>();
  const renderButton = vi.fn<(element: HTMLElement, options: Record<string, string>) => void>();
  window.google = { accounts: { id: { initialize, renderButton } } };
  return { initialize, renderButton };
}

beforeEach(() => {
  delete window.google;
  document.head.querySelectorAll("script").forEach((script) => script.remove());
});

afterEach(() => {
  delete window.google;
});

describe("GoogleLoginButton（Googleの部品が読み込み済みのとき）", () => {
  it("クライアントIDで初期化し、ボタンを置き場所に描画する", () => {
    const google = installFakeGoogle();
    const { getByTestId } = render(
      <GoogleLoginButton clientId="client-123" onCredential={vi.fn()} onLoadError={vi.fn()} />,
    );

    expect(google.initialize).toHaveBeenCalledTimes(1);
    expect(google.initialize.mock.calls[0][0].client_id).toBe("client-123");
    expect(google.renderButton).toHaveBeenCalledTimes(1);
    expect(google.renderButton.mock.calls[0][0]).toBe(getByTestId("google-login-button"));
  });

  it("Googleから受け取ったIDトークンを onCredential に渡す", () => {
    const google = installFakeGoogle();
    const onCredential = vi.fn();
    render(<GoogleLoginButton clientId="client-123" onCredential={onCredential} onLoadError={vi.fn()} />);

    google.initialize.mock.calls[0][0].callback({ credential: "id-token-abc" });

    expect(onCredential).toHaveBeenCalledWith("id-token-abc");
  });

  it("読み込み済みなら、スクリプトを重ねて読み込まない", () => {
    installFakeGoogle();
    render(<GoogleLoginButton clientId="client-123" onCredential={vi.fn()} onLoadError={vi.fn()} />);
    expect(document.head.querySelector("script")).toBeNull();
  });
});

describe("GoogleLoginButton（Googleの部品を読み込むとき）", () => {
  it("公式のスクリプトを読み込み、読み込み後にボタンを描画する", () => {
    const onLoadError = vi.fn();
    render(<GoogleLoginButton clientId="client-123" onCredential={vi.fn()} onLoadError={onLoadError} />);

    const script = document.head.querySelector("script") as HTMLScriptElement;
    expect(script.src).toBe("https://accounts.google.com/gsi/client");

    const google = installFakeGoogle();
    script.onload?.(new Event("load"));

    expect(google.renderButton).toHaveBeenCalledTimes(1);
    expect(onLoadError).not.toHaveBeenCalled();
  });

  it("スクリプトの読み込みに失敗したら onLoadError を呼ぶ", () => {
    const onLoadError = vi.fn();
    render(<GoogleLoginButton clientId="client-123" onCredential={vi.fn()} onLoadError={onLoadError} />);

    (document.head.querySelector("script") as HTMLScriptElement).onerror?.(new Event("error"));

    expect(onLoadError).toHaveBeenCalledTimes(1);
  });

  it("読み込めたのに部品が使えない場合も onLoadError を呼ぶ", () => {
    const onLoadError = vi.fn();
    render(<GoogleLoginButton clientId="client-123" onCredential={vi.fn()} onLoadError={onLoadError} />);

    (document.head.querySelector("script") as HTMLScriptElement).onload?.(new Event("load"));

    expect(onLoadError).toHaveBeenCalledTimes(1);
  });
});

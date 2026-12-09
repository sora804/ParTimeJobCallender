"use client";

// 開発用ログインの欄（開発中だけ表示する）。

/** 開発用ログインで選べる利用者。バックエンドの開発用データ(SHIFT_SEED_DEV_DATA)と同じ。 */
const DEV_LOGIN_USERS = [
  { label: "バイトとしてログイン", email: "tanaka.taro@gmail.com", isPrimary: true },
  { label: "店長・管理人としてログイン", email: "tencho.hanako@gmail.com", isPrimary: false },
];

type DevLoginPanelProps = {
  /** ログイン中で、押せないか。 */
  isDisabled: boolean;
  /** ボタンを押したときの処理。 */
  onLogin: (email: string) => void;
};

// 開発用ログインの欄を表示するコンポーネント。
// props: DevLoginPanelProps 押せないか、ログインの処理。
// 戻り値: JSX 利用者ごとのログインボタン。
export function DevLoginPanel({ isDisabled, onLogin }: DevLoginPanelProps) {
  return (
    <div>
      <p className="muted">開発用ログイン（本番では表示されません）</p>
      <div className="row">
        {DEV_LOGIN_USERS.map((devUser) => (
          <button
            key={devUser.email}
            type="button"
            className={devUser.isPrimary ? "" : "button-secondary"}
            disabled={isDisabled}
            onClick={() => onLogin(devUser.email)}
          >
            {devUser.label}
          </button>
        ))}
      </div>
    </div>
  );
}

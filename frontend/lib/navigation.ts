// 画面のメニュー（どの画面へ移動できるか）。ヘッダーのメニューとトップ画面のメニューで共通に使う。
// なぜ1か所にまとめる: 画面を増やしたときに、2つのメニューの片方だけ直し忘れるのを防ぐため。

import type { Role } from "./types";

/** メニューの1項目。 */
export type NavItem = {
  /** 移動先のパス。 */
  href: string;
  /** 表示名。 */
  label: string;
  /** 店長・管理人にだけ見せるか。 */
  managerOnly: boolean;
};

/** トップ画面のパス。トップ画面のメニューでは、自分自身へのリンクを出さないのに使う。 */
export const TOP_PATH = "/";

/** すべての画面のメニュー。並び順がそのまま表示順になる。 */
const NAV_ITEMS: NavItem[] = [
  { href: TOP_PATH, label: "トップ", managerOnly: false },
  { href: "/submit", label: "シフト提出", managerOnly: false },
  { href: "/change", label: "シフト変更", managerOnly: false },
  { href: "/schedule", label: "シフト表", managerOnly: false },
  { href: "/income", label: "予想収入", managerOnly: false },
  { href: "/admin", label: "管理画面", managerOnly: true },
];

// 役割に応じて、見せてよいメニューを返す関数。店長・管理人でなければ管理画面を出さない。
// なぜ見せないだけでよい: 権限の最終確認はバックエンドが全APIで行うため。ここは案内の見た目だけ。
// role: Role ログイン中の利用者の役割。
// 戻り値: NavItem[] 見せてよいメニュー。
export function listVisibleNavItems(role: Role): NavItem[] {
  return NAV_ITEMS.filter((item) => !item.managerOnly || role === "manager");
}

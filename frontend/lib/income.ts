// 予想収入の計算。
// なぜフロントで計算する: 時給はアプリに登録が無く、画面で入力した値を使うため（件数と合計時間はサーバーが数える）。

// 予想収入（円）を求める関数。1円未満は四捨五入する。
// totalHours: number 確定シフトの合計時間。
// hourlyWage: number 時給（円）。
// 戻り値: number 予想収入（円）。
export function calculateExpectedIncome(totalHours: number, hourlyWage: number): number {
  return Math.round(totalHours * hourlyWage);
}

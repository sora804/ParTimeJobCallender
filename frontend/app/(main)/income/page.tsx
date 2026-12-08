"use client";

// 予想収入画面（後回しの機能のため、最小限）。
// 日払いなどは考慮せず、確定シフトを全件、単純に合計する（docs-JA/全体.md）。
// 件数と合計時間はサーバーが数える。時給はアプリに登録がないため、画面で入力する値（初期値1300円）を掛けて金額にする。

import { useState } from "react";
import { api } from "@/lib/api";
import { calculateExpectedIncome } from "@/lib/income";
import { useFetch } from "@/lib/useFetch";

/** 時給の初期値（円）。 */
const DEFAULT_HOURLY_WAGE = 1300;
/** 時給として入力できる最小の値（円）。 */
const MIN_HOURLY_WAGE = 0;

// 予想収入画面を表示するコンポーネント。
// 戻り値: JSX 時給の入力欄と、件数・合計時間・予想収入。
export default function IncomePage() {
  const [hourlyWage, setHourlyWage] = useState(DEFAULT_HOURLY_WAGE);

  // ブロック: 確定シフトの件数と合計時間をサーバーから取得する
  const { data: income, error: errorMessage } = useFetch("income", () => api.getIncome());

  return (
    <>
      <h1>予想収入</h1>
      {errorMessage && <div className="message message-error">{errorMessage}</div>}
      {!income && !errorMessage && <p>読み込み中…</p>}
      {income && (
        <div className="card">
          <label htmlFor="wage">時給（円）</label>
          <input
            id="wage"
            type="number"
            min={MIN_HOURLY_WAGE}
            value={hourlyWage}
            onChange={(event) => setHourlyWage(Number(event.target.value))}
          />
          <p>確定シフト: {income.shift_count}件</p>
          <p>合計時間: {income.total_hours}時間</p>
          <p>
            <strong>予想収入: {calculateExpectedIncome(income.total_hours, hourlyWage).toLocaleString()}円</strong>
          </p>
          <p className="muted">日払いや手当は考慮しない、確定シフトの単純合計です。</p>
        </div>
      )}
    </>
  );
}

"use client";

// 画面を開いたときや、条件（表示する月・週など）が変わったときに、APIからデータを取得する部品。
// なぜ共通化: 「取得中の表示」「失敗の表示」「古い応答で上書きしない」「操作後に取得し直す」を、画面ごとに
// 書くと食い違いやすいため。状態の更新は、取得が終わった後（非同期）にだけ行う。

import { useCallback, useEffect, useRef, useState } from "react";
import { describeError } from "./api";

type FetchState<T> = {
  /** どの条件(key)で取得した結果か。条件が変わったら、古い結果は「取得中」として扱う。 */
  key: string;
  data: T | null;
  error: string | null;
};

type FetchResult<T> = {
  /** 取得した結果。取得前・失敗時は null。取得し直している間は、直前の結果を残す。 */
  data: T | null;
  /** 取得に失敗したときの説明。 */
  error: string | null;
  /** 今の条件での結果がまだ届いていないか。 */
  isLoading: boolean;
  /** 同じ条件で取得し直す（操作のあとの更新に使う）。 */
  reload: () => void;
};

// 前回の結果のうち、同じ条件のデータだけを残す関数。
// previous: FetchState<T> | null 前回の結果。
// key: string 今の条件。
// 戻り値: T | null 同じ条件で取得したデータ。違う条件・未取得なら null。
function keepDataOfSameKey<T>(previous: FetchState<T> | null, key: string): T | null {
  if (previous === null || previous.key !== key) return null;
  return previous.data;
}

// APIからデータを取得するフック。
// key: string 取得の条件を表す文字列。これが変わると取得し直す（例: "2026-11"）。
// fetcher: () => Promise<T> 実際に取得する関数。
// 戻り値: FetchResult<T> 取得結果・エラー・取得中か・取得し直す関数。
export function useFetch<T>(key: string, fetcher: () => Promise<T>): FetchResult<T> {
  const [state, setState] = useState<FetchState<T> | null>(null);
  const [reloadCount, setReloadCount] = useState(0);

  // 最新の取得関数を、effectの外から参照するための入れ物（取得関数が毎回作り直されても、取得し直しにならないように）
  const fetcherRef = useRef(fetcher);
  useEffect(() => {
    fetcherRef.current = fetcher;
  });

  // ブロック: 条件が変わったとき・取得し直すときに取得する。画面が消えた後や、条件が変わった後の古い応答は捨てる
  useEffect(() => {
    let cancelled = false;
    fetcherRef
      .current()
      .then((data) => {
        if (!cancelled) setState({ key, data, error: null });
      })
      .catch((error) => {
        // 失敗しても、同じ条件で取得済みの結果があれば残す（取得し直しの失敗で、表示が消えないように）
        if (!cancelled) setState((previous) => ({ key, data: keepDataOfSameKey(previous, key), error: describeError(error) }));
      });
    return () => {
      cancelled = true;
    };
  }, [key, reloadCount]);

  // 同じ条件で取得し直す関数。回数を増やして、取得の effect をもう一度動かす。
  const reload = useCallback(() => setReloadCount((count) => count + 1), []);

  const isCurrent = state !== null && state.key === key;
  return {
    // 条件が変わった直後は、前の条件の結果を見せない（別の月の枠が一瞬出るのを防ぐ）
    data: isCurrent ? state.data : null,
    error: isCurrent ? state.error : null,
    isLoading: !isCurrent,
    reload,
  };
}

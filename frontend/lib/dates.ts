// 日付まわりの共通関数。
// なぜ自前: 使うのは「日付キーの変換」「週・月の並べ方」だけで、日付ライブラリを入れるほどではないため（カレンダー表示のライブラリは未決定）。
// すべてブラウザのローカル時刻(日本時間)で扱う。サーバー時刻での最終判定はバックエンドが行う。

const WEEKDAY_LABELS = ["日", "月", "火", "水", "木", "金", "土"];

// 日付キー("YYYY-MM-DD")に変換する関数。
// date: Date 変換したい日付。
// 戻り値: string "YYYY-MM-DD" 形式の文字列。
export function formatDateKey(date: Date): string {
  // ブロック: 0埋めして年月日を連結する
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

// 日付キー("YYYY-MM-DD")をローカル時刻0時のDateに戻す関数。
// dateKey: string "YYYY-MM-DD" 形式の文字列。
// 戻り値: Date そのキーの日の0時。
export function parseDateKey(dateKey: string): Date {
  // ブロック: 年月日に分解してDateを作る（new Date(文字列) はUTC扱いになりずれるため使わない）
  const [year, month, day] = dateKey.split("-").map(Number);
  return new Date(year, month - 1, day);
}

// 日付を n 日ずらした新しいDateを返す関数。
// date: Date 元の日付。
// dayCount: number ずらす日数（負の数で過去）。
// 戻り値: Date ずらした後の日付。
export function addDays(date: Date, dayCount: number): Date {
  // ブロック: コピーしてから日を加算する（元のDateを書き換えない）
  const shifted = new Date(date);
  shifted.setDate(shifted.getDate() + dayCount);
  return shifted;
}

// 曜日を日本語1文字で返す関数。
// date: Date 対象の日付。
// 戻り値: string "日"〜"土"。
export function getWeekdayLabel(date: Date): string {
  return WEEKDAY_LABELS[date.getDay()];
}

// 日曜かどうかを判定する関数。
// date: Date 対象の日付。
// 戻り値: boolean 日曜ならtrue。
export function isSunday(date: Date): boolean {
  return date.getDay() === 0;
}

// 月カレンダー用に、その月を含む週の日付を日曜始まりで並べる関数。
// monthDate: Date 表示したい月の任意の日。
// 戻り値: Date[] 7の倍数個の日付（前後の月の日付を含む）。
export function getMonthGridDates(monthDate: Date): Date[] {
  // ブロック: 月の1日と末日を求める
  const firstOfMonth = new Date(monthDate.getFullYear(), monthDate.getMonth(), 1);
  const lastOfMonth = new Date(monthDate.getFullYear(), monthDate.getMonth() + 1, 0);

  // ブロック: 1日を含む週の日曜から、末日を含む週の土曜までを並べる
  const gridStart = addDays(firstOfMonth, -firstOfMonth.getDay());
  const gridEnd = addDays(lastOfMonth, 6 - lastOfMonth.getDay());
  const dates: Date[] = [];
  for (let cursor = gridStart; cursor <= gridEnd; cursor = addDays(cursor, 1)) {
    dates.push(cursor);
  }
  return dates;
}

// 週カレンダー用に、その週の月曜〜土曜を並べる関数。
// なぜ日曜を含めない: 日曜は常に休みで、表示しても空欄になるため。
// anyDateInWeek: Date その週の任意の日。
// 戻り値: Date[] 月曜から土曜までの6日分。
export function getWeekDatesMondayToSaturday(anyDateInWeek: Date): Date[] {
  // ブロック: その週の月曜を求める（日曜は直前の月曜に属するものとして扱う）
  const daysFromMonday = (anyDateInWeek.getDay() + 6) % 7;
  const monday = addDays(anyDateInWeek, -daysFromMonday);

  // ブロック: 月曜から6日分を並べる
  return Array.from({ length: 6 }, (_, index) => addDays(monday, index));
}

// "HH:MM" の2つの時刻から、勤務時間(時間)を求める関数。
// startTime: string 開始時刻 "HH:MM"。
// endTime: string 終了時刻 "HH:MM"。
// 戻り値: number 勤務時間（時間単位、小数あり）。終了が開始以前なら0。
export function calculateWorkHours(startTime: string, endTime: string): number {
  // ブロック: 分に直して差を取る
  const toMinutes = (time: string) => {
    const [hour, minute] = time.split(":").map(Number);
    return hour * 60 + minute;
  };
  const minutes = toMinutes(endTime) - toMinutes(startTime);
  return minutes > 0 ? minutes / 60 : 0;
}

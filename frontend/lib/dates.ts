// 日付まわりの共通関数。
// なぜ自前: 使うのは「日付キーの変換」「週・月の並べ方」だけで、日付ライブラリを入れるほどではないため（カレンダー表示のライブラリは未決定）。
// すべてブラウザのローカル時刻(日本時間)で扱う。サーバー時刻での最終判定はバックエンドが行う。

/** Date.getDay() の値（日曜=0）の順に並べた、曜日の表示名。 */
export const WEEKDAY_LABELS = ["日", "月", "火", "水", "木", "金", "土"];

/** 1週間の日数。週の切り替えにも使う。 */
export const DAYS_PER_WEEK = 7;
/** Date.getDay() で日曜を表す値。 */
const SUNDAY_DAY_INDEX = 0;
/** Date.getDay() で土曜を表す値。月カレンダーを土曜で終えるのに使う。 */
const SATURDAY_DAY_INDEX = 6;
/** 営業日（月曜〜土曜）の日数。日曜は常に休み。 */
const WORKING_DAYS_PER_WEEK = 6;
/** 1時間の分数。 */
const MINUTES_PER_HOUR = 60;
/** 月・日を2桁で表すための桁数。 */
const TWO_DIGITS = 2;

// 数を2桁の0埋めにする関数。
// value: number 月・日・時・分などの数。
// 戻り値: string "01" のような2桁の文字列。
export function padTwoDigits(value: number): string {
  return String(value).padStart(TWO_DIGITS, "0");
}

// 日付キー("YYYY-MM-DD")に変換する関数。
// date: Date 変換したい日付。
// 戻り値: string "YYYY-MM-DD" 形式の文字列。
export function formatDateKey(date: Date): string {
  return `${formatMonthKey(date)}-${padTwoDigits(date.getDate())}`;
}

// 月キー("YYYY-MM")に変換する関数。
// date: Date 対象の日付。
// 戻り値: string "2026-11" のような文字列。
export function formatMonthKey(date: Date): string {
  return `${date.getFullYear()}-${padTwoDigits(date.getMonth() + 1)}`;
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
  return date.getDay() === SUNDAY_DAY_INDEX;
}

// 月カレンダー用に、その月を含む週の日付を日曜始まりで並べる関数。
// monthDate: Date 表示したい月の任意の日。
// 戻り値: Date[] 7の倍数個の日付（前後の月の日付を含む）。
export function getMonthGridDates(monthDate: Date): Date[] {
  // ブロック: 月の1日と末日を求める（翌月の0日 = 今月の末日）
  const firstOfMonth = new Date(monthDate.getFullYear(), monthDate.getMonth(), 1);
  const lastOfMonth = new Date(monthDate.getFullYear(), monthDate.getMonth() + 1, 0);

  // ブロック: 1日を含む週の日曜から、末日を含む週の土曜までを並べる
  const gridStart = addDays(firstOfMonth, -firstOfMonth.getDay());
  const gridEnd = addDays(lastOfMonth, SATURDAY_DAY_INDEX - lastOfMonth.getDay());
  const dates: Date[] = [];
  for (let cursor = gridStart; cursor <= gridEnd; cursor = addDays(cursor, 1)) {
    dates.push(cursor);
  }
  return dates;
}

// 月カレンダーに見えている月キーを、重複なしで並べる関数。前後の月の日付が見えるので、1か月とは限らない。
// monthDate: Date 表示する月の任意の日。
// 戻り値: string[] ["2026-11", "2026-12"] のような月キー。
export function listVisibleMonthKeys(monthDate: Date): string[] {
  return [...new Set(getMonthGridDates(monthDate).map(formatMonthKey))];
}

// 指定した日から、指定日数分の日付キーを並べる関数。
// startDate: Date 最初の日。
// dayCount: number 何日分か。
// 戻り値: string[] 日付キー（最初の日から1日ずつ）。
export function listDateKeysFrom(startDate: Date, dayCount: number): string[] {
  return Array.from({ length: dayCount }, (_, offset) => formatDateKey(addDays(startDate, offset)));
}

// 週カレンダー用に、その週の月曜〜土曜を並べる関数。
// なぜ日曜を含めない: 日曜は常に休みで、表示しても空欄になるため。
// anyDateInWeek: Date その週の任意の日。
// 戻り値: Date[] 月曜から土曜までの6日分。
export function getWeekDatesMondayToSaturday(anyDateInWeek: Date): Date[] {
  // ブロック: その週の月曜を求める（getDay は日曜=0 なので、月曜=0 に直してから引く。日曜は直前の月曜に属する）
  const daysFromMonday = (anyDateInWeek.getDay() + WORKING_DAYS_PER_WEEK) % DAYS_PER_WEEK;
  const monday = addDays(anyDateInWeek, -daysFromMonday);

  // ブロック: 月曜から営業日の日数分を並べる
  return Array.from({ length: WORKING_DAYS_PER_WEEK }, (_, index) => addDays(monday, index));
}

// "HH:MM" を0時からの分に直す関数。
// time: string "HH:MM" の時刻。
// 戻り値: number 0時からの分。
function convertToMinutes(time: string): number {
  const [hour, minute] = time.split(":").map(Number);
  return hour * MINUTES_PER_HOUR + minute;
}

// "HH:MM" の2つの時刻から、勤務時間(時間)を求める関数。
// startTime: string 開始時刻 "HH:MM"。
// endTime: string 終了時刻 "HH:MM"。
// 戻り値: number 勤務時間（時間単位、小数あり）。終了が開始以前なら0。
export function calculateWorkHours(startTime: string, endTime: string): number {
  // ブロック: 分に直して差を取り、時間に直す
  const minutes = convertToMinutes(endTime) - convertToMinutes(startTime);
  return minutes > 0 ? minutes / MINUTES_PER_HOUR : 0;
}

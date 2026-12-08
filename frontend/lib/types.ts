// 画面とAPIで共通して使う型。バックエンド(FastAPI)の応答の形に合わせている（backend/app/api/schemas.py）。
// なぜキー名を snake_case のまま使う: APIの応答をそのまま受け取れ、変換のコードと食い違いの余地を作らないため。
// なぜここに集約: バックエンドのOpenAPIから型を自動生成する案に切り替えるとき、この1ファイルを差し替えるだけで済むようにするため。

/** 利用者の役割。店長と管理人は同じ権限のため、まとめて manager とする（docs-JA/未決定.md の決定事項）。 */
export type Role = "worker" | "manager";

/** 枠の種類。ランチ(lunch)かディナー(dinner)。 */
export type SlotKind = "lunch" | "dinner";

/** 利用者（ログイン中の自分、許可リストの一人）。 */
export type User = {
  email: string;
  name: string;
  role: Role;
  /** false のとき、ログイン済みでも以降の操作を拒否する。 */
  active: boolean;
};

/** 確定済みシフト。提出した時点で確定する（早い者勝ちの自動承認）。 */
export type Shift = {
  id: number;
  user_email: string;
  user_name: string;
  /** 枠のキー。`{YYYY-MM-DD}-{lunch|dinner}` の形式。 */
  slot_key: string;
  /** "HH:MM" 形式。 */
  start_time: string;
  /** "HH:MM" 形式。 */
  end_time: string;
  note: string;
};

/** 提出・変更の入力。 */
export type ShiftInput = {
  slot_key: string;
  start_time: string;
  end_time: string;
  note: string;
};

/** シフトの時間と備考。提出・変更の入力欄で使う。 */
export type ShiftTimes = Pick<ShiftInput, "start_time" | "end_time" | "note">;

/** 枠が押せない理由。 */
export type BlockReason = "sunday" | "closed_day" | "before_open" | "after_deadline" | "full";

/** 枠の状態（GET /slots の1件）。押せるかどうかの判定はサーバーが行う。 */
export type Slot = {
  slot_key: string;
  /** "YYYY-MM-DD" 形式。 */
  date: string;
  kind: SlotKind;
  capacity: number;
  confirmed_count: number;
  /** 押せるなら null。押せないなら理由。 */
  blocked_reason: BlockReason | null;
};

/** シフト表の1日分（GET /schedule）。 */
export type ScheduleDay = {
  date: string;
  lunch: Shift[];
  dinner: Shift[];
};

/** 予想収入の元データ（GET /income）。金額への換算はフロントで行う。 */
export type Income = {
  shift_count: number;
  total_hours: number;
};

/** 営業しない日（祝日、臨時休業など）。日曜は固定で休みのため、ここには入れない。 */
export type ClosedDay = {
  /** "YYYY-MM-DD" 形式。 */
  date: string;
  reason: string;
};

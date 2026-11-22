"use client";

// 管理画面（店長・管理人のみ）。枠の人数調整、シフトの取消・手動追加、許可リスト、営業しない日を扱う。
// 画面を隠すのは見た目上の案内で、権限の最終確認はバックエンドが全APIで行う（バイトが呼ぶと 403）。

import { useState } from "react";
import { api, describeError } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { addDays, formatDateKey } from "@/lib/dates";
import { formatDateLabel, formatSlotLabel } from "@/lib/format";
import { buildSlotKey, DEFAULT_TIMES, SLOT_KIND_LABELS } from "@/lib/rules";
import { useFetch } from "@/lib/useFetch";
import type { Role, Shift, SlotKind } from "@/lib/types";

type TabName = "capacity" | "shifts" | "users" | "closedDays";

const TAB_LABELS: Record<TabName, string> = {
  capacity: "枠の人数",
  shifts: "シフト",
  users: "許可リスト",
  closedDays: "営業しない日",
};

const SLOT_KINDS: SlotKind[] = ["lunch", "dinner"];

/** 人数調整で表示する、今日からの日数。 */
const CAPACITY_VIEW_DAYS = 14;

/** 各タブが、失敗の説明を親に伝えるための関数。成功したら null を渡して表示を消す。 */
type ReportError = (message: string | null) => void;

export default function AdminPage() {
  const { user } = useAuth();
  const [tab, setTab] = useState<TabName>("capacity");
  const [message, setMessage] = useState<string | null>(null);

  // ブロック: 店長・管理人以外には何も操作させない
  if (user?.role !== "manager") {
    return <div className="message message-error">この画面は店長・管理人のみ利用できます。</div>;
  }

  return (
    <>
      <h1>管理画面</h1>
      <div className="tabs">
        {(Object.keys(TAB_LABELS) as TabName[]).map((tabName) => (
          <button
            key={tabName}
            type="button"
            className={tab === tabName ? "is-current" : ""}
            onClick={() => {
              setTab(tabName);
              setMessage(null);
            }}
          >
            {TAB_LABELS[tabName]}
          </button>
        ))}
      </div>
      {message && <div className="message message-error">{message}</div>}

      {tab === "capacity" && <CapacityTab onError={setMessage} />}
      {tab === "shifts" && <ShiftsTab onError={setMessage} />}
      {tab === "users" && <UsersTab onError={setMessage} />}
      {tab === "closedDays" && <ClosedDaysTab onError={setMessage} />}
    </>
  );
}

// 今日から N 日分の日付キーと、その日が含まれる月のキーを求める関数。
// today: Date 今日。
// dayCount: number 何日分か。
// 戻り値: { dateKeys: string[]; monthKeys: string[] } 日付キーと、重複のない月キー。
function buildDateRange(today: Date, dayCount: number): { dateKeys: string[]; monthKeys: string[] } {
  const dateKeys = Array.from({ length: dayCount }, (_, offset) => formatDateKey(addDays(today, offset)));
  return { dateKeys, monthKeys: [...new Set(dateKeys.map((dateKey) => dateKey.slice(0, 7)))] };
}

// 枠の人数調整タブ。確定済み人数未満にはできない（サーバーが拒否する）。
// props: { onError: ReportError } 失敗を親に伝える関数。
// 戻り値: JSX 今日から2週間分の枠と、上限の入力欄・更新ボタン。
function CapacityTab({ onError }: { onError: ReportError }) {
  // ブロック: 表示範囲（今日から2週間）の枠を、月ごとに取得して1つにまとめる
  const { dateKeys, monthKeys } = buildDateRange(new Date(), CAPACITY_VIEW_DAYS);
  const {
    data: slots,
    error: loadError,
    reload: reloadSlots,
  } = useFetch(monthKeys.join(","), async () => (await Promise.all(monthKeys.map((month) => api.listSlots(month)))).flat());

  // 入力途中の上限人数（枠のキー → 入力値）。「更新」を押すまではサーバーには送らない。
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [isBusy, setIsBusy] = useState(false);

  // 上限人数を更新する関数。
  // slotKey: string 枠のキー。
  const updateCapacity = async (slotKey: string): Promise<void> => {
    setIsBusy(true);
    try {
      await api.updateCapacity(slotKey, Number(drafts[slotKey]));
      onError(null);
      setDrafts((current) => Object.fromEntries(Object.entries(current).filter(([key]) => key !== slotKey)));
      reloadSlots();
    } catch (error) {
      onError(describeError(error));
    } finally {
      setIsBusy(false);
    }
  };

  // ブロック: 表示範囲の日付のうち、日曜と営業しない日は出さない
  const slotByKey = new Map((slots ?? []).map((slot) => [slot.slot_key, slot]));
  const visibleDateKeys = dateKeys.filter((dateKey) => {
    const lunch = slotByKey.get(buildSlotKey(dateKey, "lunch"));
    return lunch !== undefined && lunch.blocked_reason !== "sunday" && lunch.blocked_reason !== "closed_day";
  });

  return (
    <>
      <p className="muted">日曜と営業しない日は表示しません。確定済みの人数未満にはできません。</p>
      {loadError && <div className="message message-error">{loadError}</div>}
      {slots === null && !loadError && <p>読み込み中…</p>}
      {visibleDateKeys.map((dateKey) => (
        <div key={dateKey} className="card">
          <strong>{formatDateLabel(dateKey)}</strong>
          {SLOT_KINDS.map((slotKind) => {
            const slotKey = buildSlotKey(dateKey, slotKind);
            const slot = slotByKey.get(slotKey);
            if (!slot) return null;
            const draft = drafts[slotKey];
            const isChanged = draft !== undefined && draft !== "" && Number(draft) !== slot.capacity;
            return (
              <div key={slotKey} className="row-between" style={{ marginTop: 6 }}>
                <span>
                  {SLOT_KIND_LABELS[slotKind]}（確定 {slot.confirmed_count}人）
                </span>
                <span className="row">
                  <input
                    type="number"
                    min={0}
                    aria-label={`${formatSlotLabel(slotKey)}の上限人数`}
                    style={{ width: "6em" }}
                    value={draft ?? String(slot.capacity)}
                    onChange={(e) => setDrafts((current) => ({ ...current, [slotKey]: e.target.value }))}
                  />
                  <button
                    type="button"
                    disabled={!isChanged || isBusy}
                    aria-label={`${formatSlotLabel(slotKey)}の上限人数を更新`}
                    onClick={() => void updateCapacity(slotKey)}
                  >
                    更新
                  </button>
                </span>
              </div>
            );
          })}
        </div>
      ))}
    </>
  );
}

// シフトの取消・手動追加タブ。
// props: { onError: ReportError } 失敗を親に伝える関数。
// 戻り値: JSX 手動追加フォームと、確定済みシフトの一覧。
function ShiftsTab({ onError }: { onError: ReportError }) {
  // ブロック: シフトと利用者の一覧を取得する（追加・取消のあとは取得し直す）
  const { data, error: loadError, reload } = useFetch("admin-shifts", () =>
    Promise.all([api.adminListShifts(), api.adminListUsers()]),
  );
  const [shifts, users] = data ?? [null, []];
  const [isBusy, setIsBusy] = useState(false);

  // ブロック: 手動追加フォームの入力状態（利用者は、選ぶまでは一覧の先頭）
  const [selectedEmail, setSelectedEmail] = useState<string | null>(null);
  const userEmail = selectedEmail ?? users[0]?.email ?? "";
  const [dateKey, setDateKey] = useState(() => formatDateKey(new Date()));
  const [slotKind, setSlotKind] = useState<SlotKind>("lunch");

  // 手動追加を実行する関数。成功したらメッセージを消し、失敗なら理由を出す。
  const addShiftManually = async (): Promise<void> => {
    setIsBusy(true);
    try {
      await api.adminAddShift(userEmail, {
        slot_key: buildSlotKey(dateKey, slotKind),
        start_time: DEFAULT_TIMES[slotKind].start,
        end_time: DEFAULT_TIMES[slotKind].end,
        note: "手動追加",
      });
      onError(null);
      reload();
    } catch (error) {
      onError(describeError(error));
    } finally {
      setIsBusy(false);
    }
  };

  // 取消を確認してから実行する関数。
  // shift: Shift 取り消すシフト。
  const confirmAndCancel = async (shift: Shift): Promise<void> => {
    if (!window.confirm(`${shift.user_name}さんのシフトを取り消します。よろしいですか？`)) return;
    try {
      await api.adminCancelShift(shift.id);
      onError(null);
      reload();
    } catch (error) {
      onError(describeError(error));
    }
  };

  return (
    <>
      <div className="card">
        <strong>手動追加</strong>
        <label htmlFor="add-user">利用者</label>
        <select id="add-user" value={userEmail} onChange={(e) => setSelectedEmail(e.target.value)}>
          {users.map((user) => (
            <option key={user.email} value={user.email}>
              {user.name}
            </option>
          ))}
        </select>
        <label htmlFor="add-date">日付</label>
        <input id="add-date" type="date" value={dateKey} onChange={(e) => setDateKey(e.target.value)} />
        <label htmlFor="add-kind">枠</label>
        <select id="add-kind" value={slotKind} onChange={(e) => setSlotKind(e.target.value as SlotKind)}>
          {SLOT_KINDS.map((kind) => (
            <option key={kind} value={kind}>
              {SLOT_KIND_LABELS[kind]}
            </option>
          ))}
        </select>
        <p>
          <button type="button" disabled={isBusy || !userEmail} onClick={() => void addShiftManually()}>
            追加する
          </button>
        </p>
      </div>

      <h2>確定済みシフト</h2>
      {loadError && <div className="message message-error">{loadError}</div>}
      {shifts === null && !loadError && <p>読み込み中…</p>}
      {shifts?.map((shift) => (
        <div key={shift.id} className="row-between card">
          <span>
            {formatSlotLabel(shift.slot_key)}　{shift.user_name}　{shift.start_time}〜{shift.end_time}
          </span>
          <button type="button" className="button-danger" onClick={() => void confirmAndCancel(shift)}>
            取消
          </button>
        </div>
      ))}
    </>
  );
}

// 許可リスト管理タブ。@gmail.com のみ登録できる（サーバーが検証する）。
// props: { onError: ReportError } 失敗を親に伝える関数。
// 戻り値: JSX 追加フォームと、利用者の一覧。
function UsersTab({ onError }: { onError: ReportError }) {
  const { user: me } = useAuth();
  // ブロック: 利用者の一覧を取得する（追加・削除のあとは取得し直す）
  const { data: users, error: loadError, reload } = useFetch("admin-users", () => api.adminListUsers());
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [role, setRole] = useState<Role>("worker");
  const [isBusy, setIsBusy] = useState(false);

  // 追加を実行する関数。成功したら入力欄を空にする。
  const addUser = async (): Promise<void> => {
    setIsBusy(true);
    try {
      await api.adminAddUser({ email, name, role });
      onError(null);
      setEmail("");
      setName("");
      reload();
    } catch (error) {
      onError(describeError(error));
    } finally {
      setIsBusy(false);
    }
  };

  // 削除を実行する関数。
  // targetEmail: string 削除する利用者のメール。
  const removeUser = async (targetEmail: string): Promise<void> => {
    try {
      await api.adminRemoveUser(targetEmail);
      onError(null);
      reload();
    } catch (error) {
      onError(describeError(error));
    }
  };

  return (
    <>
      <div className="card">
        <strong>追加</strong>
        <label htmlFor="user-email">メールアドレス（@gmail.com）</label>
        <input id="user-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} />
        <label htmlFor="user-name">名前</label>
        <input id="user-name" value={name} onChange={(e) => setName(e.target.value)} />
        <label htmlFor="user-role">ロール</label>
        <select id="user-role" value={role} onChange={(e) => setRole(e.target.value as Role)}>
          <option value="worker">バイト</option>
          <option value="manager">店長・管理人</option>
        </select>
        <p>
          <button type="button" disabled={isBusy} onClick={() => void addUser()}>
            追加する
          </button>
        </p>
      </div>

      <h2>登録済み</h2>
      {loadError && <div className="message message-error">{loadError}</div>}
      {users === null && !loadError && <p>読み込み中…</p>}
      {users?.map((listedUser) => (
        <div key={listedUser.email} className="row-between card">
          <span>
            {listedUser.name}　<span className="muted">{listedUser.email}</span>
            <span className="badge">{listedUser.role === "manager" ? "店長・管理人" : "バイト"}</span>
          </span>
          {/* ブロック: 自分自身は削除できないようにする（管理できる人がいなくなるのを防ぐ。サーバーも拒否する） */}
          <button
            type="button"
            className="button-danger"
            disabled={listedUser.email === me?.email}
            onClick={() => void removeUser(listedUser.email)}
          >
            削除
          </button>
        </div>
      ))}
    </>
  );
}

// 営業しない日の設定タブ。日曜は固定で休みのため、設定は不要。
// props: { onError: ReportError } 失敗を親に伝える関数。
// 戻り値: JSX 追加フォームと、設定済みの日の一覧。
function ClosedDaysTab({ onError }: { onError: ReportError }) {
  // ブロック: 営業しない日の一覧を取得する（追加・削除のあとは取得し直す）
  const { data: closedDays, error: loadError, reload } = useFetch("admin-closed-days", () =>
    api.adminListClosedDays(),
  );
  const [date, setDate] = useState("");
  const [reason, setReason] = useState("");
  const [isBusy, setIsBusy] = useState(false);

  // 追加を実行する関数。成功したら入力欄を空にする。
  const addDay = async (): Promise<void> => {
    setIsBusy(true);
    try {
      await api.adminAddClosedDay({ date, reason });
      onError(null);
      setDate("");
      setReason("");
      reload();
    } catch (error) {
      onError(describeError(error));
    } finally {
      setIsBusy(false);
    }
  };

  // 削除を実行する関数。
  // targetDate: string 削除する日付。
  const removeDay = async (targetDate: string): Promise<void> => {
    try {
      await api.adminRemoveClosedDay(targetDate);
      onError(null);
      reload();
    } catch (error) {
      onError(describeError(error));
    }
  };

  return (
    <>
      <p className="muted">日曜は常に休みのため、設定不要です。</p>
      <div className="card">
        <label htmlFor="closed-date">日付</label>
        <input id="closed-date" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
        <label htmlFor="closed-reason">理由（祝日、臨時休業など）</label>
        <input id="closed-reason" value={reason} onChange={(e) => setReason(e.target.value)} />
        <p>
          <button type="button" disabled={isBusy} onClick={() => void addDay()}>
            追加する
          </button>
        </p>
      </div>
      {loadError && <div className="message message-error">{loadError}</div>}
      {closedDays === null && !loadError && <p>読み込み中…</p>}
      {closedDays?.map((closedDay) => (
        <div key={closedDay.date} className="row-between card">
          <span>
            {formatDateLabel(closedDay.date)}　{closedDay.reason}
          </span>
          <button type="button" className="button-danger" onClick={() => void removeDay(closedDay.date)}>
            削除
          </button>
        </div>
      ))}
    </>
  );
}

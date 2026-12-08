"""【ドメイン層】シフトの登録・変更で受け渡す入力の型。

なぜまとめる: 提出・手動追加・変更・DB登録で同じ値（枠・時間・備考）を引数で持ち回ると、引数が多くなり順番を間違えやすいため。
なぜドメイン層: サービス層とリポジトリ層の両方から使うため（リポジトリはサービスに依存できない）。
"""

from dataclasses import dataclass, replace


@dataclass(frozen=True)
class ShiftChange:
    """シフトの時間と備考。変更のときはこれだけを受け取る。

    start_time: str 開始 "HH:MM"。
    end_time: str 終了 "HH:MM"。
    note: str 備考。
    """

    start_time: str
    end_time: str
    note: str


@dataclass(frozen=True)
class ShiftRequest:
    """提出するシフト1件分。誰の・どの枠の・どの時間か。

    user_email: str 提出する利用者のメール。
    slot_key: str 枠のキー。
    times: ShiftChange 時間と備考。
    """

    user_email: str
    slot_key: str
    times: ShiftChange

    def replace_email(self, user_email: str) -> "ShiftRequest":
        """メールだけを差し替えた新しい入力を作る関数（小文字にそろえたメールに差し替えるため）。
        user_email: str 新しいメール。
        戻り値: ShiftRequest 差し替えた入力。
        """

        return replace(self, user_email=user_email)


@dataclass(frozen=True)
class OwnedShift:
    """本人が操作するシフト。どのシフトを、誰が操作するか。

    なぜまとめる: 変更・キャンセルで、シフトのIDと操作する本人を必ず一緒に使うため。
    shift_id: int シフトのID。
    owner_email: str 操作する本人のメール。持ち主と一致しなければ、シフトは無い扱いになる。
    """

    shift_id: int
    owner_email: str

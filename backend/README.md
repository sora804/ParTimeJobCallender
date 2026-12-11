  # バックエンド設計

シフト管理appのバックエンド。要件の出典はNotionの「シフト管理app」ページ。

## 前提

| 項目 | 内容 |
| --- | --- |
| 規模 | 利用者20人、1店舗、同時アクセス3人 |
| 予算 | 0円 |
| 運用者 | 管理人 |
| 制約 | 定期実行が必要なため Lambda は不可 |
| 技術スタック | Python 3.13 + FastAPI + PostgreSQL（[../docs-JA/backend/技術スタック.md](../docs-JA/backend/技術スタック.md)）。ホスティング先は未定 |

## 責務

1. 認証・認可
2. シフトの提出・変更・キャンセル
3. 枠の管理（上限人数、営業しない日）
4. 同時押下の競合制御
5. カレンダー連携
6. メール通知と定期実行
7. バックアップとログ

## 認証・認可

**Google認証を採用する。** パスワードは持たない。

- Googleログインのみ。ログイン後にサーバー側でドメインが `@gmail.com` か確認し、違えば拒否する。
- 事前登録した許可リストにいるメールアドレスだけ利用可。
- ロールは `バイト` と `店長・管理人` の2種類。

### 方式
- OpenID Connect（Google Identity Services）を使う。フロントがGoogleのIDトークン（JWT）を取得し、バックエンドへ送って検証する。
- クライアントIDはGoogle Cloudコンソールで発行する（0円）。承認済みオリジンにWebサイトのURLを登録する。
- Googleが返した値をバックエンドが検証せずに信用してはならない。判定はすべてサーバー側で行う。

### ログインの流れ
1. 利用者がフロントで「Googleでログイン」を押す。
2. フロントがGoogleからIDトークンを受け取る。
3. フロントが `POST /auth/google` にIDトークンを送る。
4. バックエンドがトークンを検証する（下記）。
5. 検証を通ったら、`email` が許可リストにあるか確認する。
6. 許可されていれば、セッションを発行してロールを返す。許可されていなければ拒否する。

### IDトークンの検証項目
- 署名: Googleの公開鍵（JWKS）で検証する。鍵はキャッシュし、期限切れ時に再取得する。
- `iss` が `https://accounts.google.com` であること。
- `aud` が自アプリのクライアントIDであること。
- `exp` が期限内であること。
- `email_verified` が `true` であること。
- `email` が `@gmail.com` で終わること。大文字小文字は区別せず、小文字に正規化して比較する。

### 利用者の識別
- DBの利用者の主キーはメールアドレス。許可リストをメールで事前登録するため、ログイン前は `sub` が分からない。
- 初回ログイン時にGoogleの `sub`（不変のID）を紐付け、以降は `sub` が違えば拒否する。メールアドレスは再利用の可能性があるため。

### セッション
- 検証後にバックエンドが独自のセッションを発行する。方式はサーバー側（DB）に保存（実装済み）。
- Cookieで持つ場合は `HttpOnly`、`Secure`、`SameSite` を設定する。
- 有効期限を設ける（目安は数日〜数週間。LINEから開くたびの再ログインを避けるため）。
- ロールの変更や許可リストからの削除は、次のリクエストから反映する（毎回DBを確認する）。

### 認可
- 全APIで、セッションの確認と許可リストの確認を行う。
- 管理系API（`/admin/*`）は、ロールが `店長・管理人` のときだけ通す。
- 許可リストから外された利用者は、ログイン済みでも以降のAPIを拒否する。

### 拒否時の扱い
- `@gmail.com` 以外、許可リスト外、トークン不正は、いずれも同じ「利用できません」の応答にする。理由を細かく返さない。
- 拒否したログイン試行はログに残す。
- Googleログインを使うためパスワード管理は不要。パスワードのリセットやロックアウトの仕組みは作らない。

### 注意点
- LINEのアプリ内ブラウザでは、Googleが認証を拒否することがある（`disallowed_useragent`）。外部ブラウザで開く導線が必要になる可能性があり、実機で確認する。
- `@gmail.com` のみとするため、Google Workspaceのアカウントは使えない。

| 操作 | バイト | 店長・管理人 |
| --- | :-: | :-: |
| シフト提出・変更・キャンセル（自分の分） | ○ | ○ |
| シフト表の閲覧 | ○ | ○ |
| 予想収入の閲覧（後回し） | ○ | ○ |
| 枠の人数調整 | × | ○ |
| 確定済みシフトの取消・手動追加 | × | ○ |
| 許可リストの管理 | × | ○ |
| 営業しない日の設定 | × | ○ |

※店長と管理人は同じロール・同じ権限として扱う（決定）。

## データモデル（実装済み。定義は `app/infrastructure/database.py`）

### 枠（slot）
- キー: `{y-m-d}-{lunch|dinner}`（例: `2026-12-01-dinner`）
- `capacity`: 上限かつ必要人数。初期値3。管理画面で変更可。ただし確定済み人数未満にはできない。
- `confirmed_count` が `capacity` に達したら新規受付を禁止する。
- DBには、初期値から変更した枠の上限だけを保存する（`slot_capacities`）。全枠の行を作らずに済むため。

### シフト（shift）
- 利用者、枠、時間（デフォルトはランチまたはディナー）、備考、提出時刻（ミリ秒）
- 状態の列は持たない。登録されている行はすべて確定で、キャンセルは行を削除する。理由: 自動承認のため、承認待ちの状態がない。
- シェアフル枠も提出対象（要件）。現在のコードには、シェアフル枠を区別する仕組みはない。

### 利用者（user）
- メールアドレス、表示名、ロール、有効／無効（許可リスト）、Googleの `sub`

### 営業しない日（closed_day）
- 日付、理由（祝日、臨時休業など）。日曜は常に休み（設定不要で固定）。

## 業務ルール

### 受付期間
- 受付開始: シフト日の1週間前から。
- 提出期限:
  - ランチ: 前日24時
  - ディナー: 当日15時
- 期限前は変更・キャンセル可。期限後は時間変更・キャンセルとも不可。
- 日曜、営業しない日は提出・変更とも不可。
- これらの判定はフロントの表示だけに頼らず、**API側で必ず検証する**。

### 競合制御（非機能要件）
- 押した時刻はWebサーバーの時間で定義する（ミリ秒まで）。
- 同時刻の場合はランダムで1人を通す。
- 落ちた人には「すでに枠が埋まっていた」と、別日を案内するメッセージを返す。
- 実装方針: 枠ごとの上限チェックと登録を1トランザクションで行い、同時にコミットできるのは上限人数までとする。同時刻判定の細部は要検討。

### 確定
- 早い者勝ちで自動承認し、データを登録する（実装済み）。
- その後のカレンダー予定の作成とメール送信は未実装。

## API（実装済み）

| メソッド | パス | 概要 | 権限 |
| --- | --- | --- | --- |
| POST | `/auth/google` | Googleログイン、ドメイン・許可リスト確認 | - |
| POST | `/auth/dev-login` | 開発用ログイン（設定で有効なときだけ） | - |
| POST | `/auth/logout` | セッションの削除 | - |
| GET | `/auth/me` | ログイン中の利用者 | 全員 |
| GET | `/slots?month=` | 月の枠一覧（残枠、押せる／押せない状態） | 全員 |
| POST | `/shifts` | シフト提出 | 全員 |
| GET | `/shifts/me` | 自分の確定済みシフト一覧 | 全員 |
| PATCH | `/shifts/{id}` | 時間変更 | 本人（期限前） |
| DELETE | `/shifts/{id}` | キャンセル | 本人（期限前） |
| GET | `/schedule?week=` | シフト表（週、名簿・時間） | 全員 |
| GET | `/income` | 確定シフトの件数と合計時間 | 全員 |
| PATCH | `/admin/slots/{key}` | 枠の人数調整 | 管理 |
| GET | `/admin/shifts` | 全員の確定シフト一覧 | 管理 |
| DELETE | `/admin/shifts/{id}` | 確定済みシフトの取消 | 管理 |
| POST | `/admin/shifts` | 手動追加 | 管理 |
| GET/POST | `/admin/users` | 許可リストの一覧・追加 | 管理 |
| DELETE | `/admin/users/{email}` | 許可リストから削除 | 管理 |
| GET/POST | `/admin/closed-days` | 営業しない日の一覧・追加 | 管理 |
| DELETE | `/admin/closed-days/{date}` | 営業しない日の削除 | 管理 |

- シフトの登録・変更は、結果のシフトを応答で返す（pushはしない）。
- フロントとのやり取りの形式はREST／JSON。実装済み。仕様書は起動後の `/docs`（Swagger UI）と `/openapi.json` で見られる。

## カレンダー連携

**自動作成は未実装。** 手動追加のリンクは、フロントのシフト表にある。

- シフトが確定しデータ登録が終わったら、登録メールアドレスを元にGoogleカレンダーの予定を作成する。
- 自動追加に失敗した場合に備え、フロント側に手動追加の導線を用意する（フロントREADME参照）。

## 通知・定期実行

**未実装。** 以下は要件。

定期実行が必要。Lambdaは不可なので常駐プロセスまたはcron系のスケジューラを使う。

| 通知 | タイミング | 宛先 |
| --- | --- | --- |
| 確定メール | 自動承認の直後 | 本人 |
| 前日リマインド | 前日17時 | 本人 |
| 当日リマインド | 当日朝8時 | 本人 |
| 不足通知 | 各枠の提出期限（ランチ: 前日24時、ディナー: 当日15時） | 店長・管理人 |

- 不足通知は「満員人数 − 確定人数」が1以上のときだけ送る。
- 不足時のシェアフル手配は店長が手動で行う。アプリとシェアフルは連携しない。

### メール送信失敗時
1. ログを残す。
2. 管理人にメールで通知する。
3. 管理人にも送れなかった場合はログだけ残す。
4. ログは毎週AIに確認させる（方法は未定）。

## バックアップ
- DBのバックアップを定期的に個人PCに取る。方法（スケジュール、世代数、取得経路）は未定。

## セキュリティ
- 海外アクセスをブロックする（要件に記載のみ。詳細は未定）。
- セッション確認と許可リスト確認は全APIで実施する（詳細は「認証・認可」）。

## 未決定事項
- ホスティング先（0円で定期実行できるもの）
- バックアップの取得方法
- メールの送信手段（0円の範囲）
- 海外アクセスブロックの実現方法
- 同時押下の「ランダム選出」の具体的な実装
- LINEボットとWebの認証の紐付け


## アーキテクチャ（レイヤード）

リクエストを「受け取る層」「業務を判断する層」「DBを読み書きする層」に分け、**上の層が下の層だけを呼ぶ**。

### なぜレイヤードにしたか

| 理由 | 内容 |
| --- | --- |
| 業務ルールをHTTPから切り離せる | 「上限を超えて確定しない」「期限後は変更不可」を、HTTPなしの関数としてテストできる（`tests/services/`）。画面やAPIの形を変えても、ルールは壊れにくい |
| 変更の影響範囲が決まる | 受付ルールを変えるなら `domain/rules.py`、DBを替えるなら `infrastructure/` と `repositories/`、APIの形を変えるなら `api/`、と触る場所が決まる |
| 規模に合う | 約20人・1店舗で、層は4つに絞った。ヘキサゴナルやDDDのような、ポートとアダプタの抽象化は過剰と判断した |
| 決まりをテストで守れる | 層をまたぐ便利な近道（API層からDBを直接呼ぶなど）は、コードが増えるうちに入り込みやすい。importを調べるテスト（`tests/test_architecture.py`）で、破ると落ちるようにした |

### 層と、依存の向き

```
        ┌──────────────────────────────────────────────┐
        │ api/            【API層】HTTPの入口と出口         │  Cookie・JSON・ステータスコード
        └───────────────────────┬──────────────────────┘
                                ▼ 呼ぶ
        ┌──────────────────────────────────────────────┐
        │ services/       【サービス層】業務の手順と判断     │  トランザクションの境界もここ
        └───────┬───────────────────────────┬──────────┘
                ▼ 呼ぶ                      ▼ 使う
        ┌───────────────────┐       ┌─────────────────┐
        │ repositories/     │       │ domain/         │  純粋な関数と例外だけ。
        │ 【リポジトリ層】SQL │       │ 【ドメイン層】    │  どこにも依存しない
        └─────────┬─────────┘       │  受付ルール       │
                  ▼ 使う             └─────────────────┘
        ┌──────────────────────────────────────────────┐
        │ infrastructure/ 【インフラ層】DB接続・Google検証   │  外の世界との境目
        └──────────────────────────────────────────────┘
        main.py（組み立て）と config.py（設定）は、層の外にあり、各層をつなぐだけ
```

| 層 | 置き場所 | 責任 | してはいけないこと |
| --- | --- | --- | --- |
| API | `app/api/` | リクエストの受け取り（型の検証）、Cookieの設定、サービスの呼び出し、応答の形（`response_model`）、エラーの形 | 業務の判断。DBを直接触ること（`repositories` のimport禁止） |
| サービス | `app/services/` | 1つの操作の手順（確認→保存→結果）。トランザクションの開始と終了。業務のエラー（`DomainError`）を投げる | HTTPを知ること（`fastapi` のimport禁止）。設定を直接読むこと（必要な値は引数で受け取る） |
| ドメイン | `app/domain/` | 受付ルール（期限・日曜・満員の判定）、メールの正規化、業務のエラーの型。日時は引数で受け取る | DB・HTTP・設定・時計に依存すること |
| リポジトリ | `app/repositories/` | SQLの実行だけ（保存と取得）。テーブルごとに1ファイル | 業務ルールの判定（`domain.rules` のimport禁止） |
| インフラ | `app/infrastructure/` | PostgreSQLの接続・テーブル作成・トランザクション、GoogleのIDトークン検証 | 上の層に依存すること |

- **サービス層がトランザクションを持つ理由:** 「人数を数える→登録する」を1つの塊にするのは業務上の要件のため。リポジトリは1回のSQLだけを担当し、塊の範囲を決めるのはサービスにする。
- **日時を引数で受け取る理由:** 現在時刻を関数の中で読むと、境界（期限ちょうど）のテストができない。`api/dependencies.py` の `get_now` だけが時計を読み、テストでは固定の時刻に差し替える。
- **サービスが `psycopg` を直接使わない理由:** DB接続の型は `infrastructure.database.Connection` として使う。DBを替えるとき、影響が出る場所を限るため。

### ファイルの一覧

```
backend/app/
├── main.py                       組み立て: create_app() が設定・DB・ルーター・エラー処理をつなぐ
├── config.py                     設定: load_settings() が環境変数から Settings を作る
├── api/                          【API層】
│   ├── dependencies.py           get_request_context / get_current_user / get_authenticated_request / get_login_request / require_manager
│   ├── schemas.py                リクエスト・レスポンスの型（OpenAPIの元）
│   ├── error_handlers.py         DomainError と入力エラーを {code, message} にする
│   └── routers/
│       ├── auth.py               /auth/dev-login, /auth/google, /auth/logout, /auth/me
│       ├── shifts.py             /slots, /shifts, /shifts/me, /shifts/{id}, /schedule, /income
│       └── admin.py              /admin/*（店長・管理人のみ）
├── services/                     【サービス層】
│   ├── request_context.py        RequestContext（DB接続と現在時刻）
│   ├── auth_service.py           ログイン・セッション・Googleのclaims確認・権限確認
│   ├── shift_service.py          提出（競合制御）・変更・キャンセル・管理者の取消と手動追加
│   ├── slot_service.py           月の枠の一覧・上限人数・営業しない日の集合・別の空き枠の検索
│   ├── schedule_service.py       週のシフト表・予想収入
│   ├── user_service.py           許可リストの管理・起動時の初期登録
│   └── closed_day_service.py     営業しない日の管理
├── domain/                       【ドメイン層】
│   ├── rules.py                  get_block_reason / get_submission_deadline / get_opening_time ほか
│   ├── shift_inputs.py           ShiftRequest / ShiftChange / OwnedShift（シフトの入力）
│   ├── user_inputs.py            SeedUser（利用者の入力）
│   └── errors.py                 DomainError（status_code, code, message。追加情報は add_extra）
├── repositories/                 【リポジトリ層】（SQLだけ）
│   ├── users.py  sessions.py  shifts.py  capacities.py  closed_days.py
│   └── base.py                   行を辞書にする convert_to_dict / convert_to_dicts
└── infrastructure/               【インフラ層】
    ├── database.py               connect / init_db / locked_write_transaction / Connection
    └── google_id_token.py        verify_google_id_token（google-auth でGoogleのトークンを検証）
```

### データの流れ

どの操作も、同じ形で流れる。

```
ブラウザ ──JSON──▶ Next.js(rewrites) ──▶ [API層]            [サービス層]            [リポジトリ層]      [DB]
                                         型の検証 ─────▶ 業務の判断 ─────▶ SQL ─────▶ PostgreSQL
                                         (schemas.py)     (DomainError)      (dictを返す)
ブラウザ ◀──JSON── Next.js ◀── response_model で整形 ◀── dict ◀──────── dict ◀──── 行
                     エラーは DomainError ─▶ error_handlers.py ─▶ {code, message, ...追加情報}
```

- 層のあいだを渡るデータは、**API層の中ではPydanticの型、それより下では素の値と `dict`**。Pydanticの型をサービス以下に持ち込まない（HTTPの入出力の型は、API層に閉じる）。
- 関数の引数は3つまで（CLAUDE.md）。ほぼ全処理が使う「DB接続と現在時刻」は `RequestContext` に、一緒に使う値は `ShiftRequest` などの型にまとめて渡す。理由: 引数の順番の間違いを防ぎ、呼び出しを読みやすくするため。`tests/test_code_style.py` で守る。
- 失敗は戻り値ではなく **`DomainError` を投げて伝える**。サービスで投げ、`api/error_handlers.py` が1か所で `{code, message}` に変える。

#### 1. 認証済みのリクエストが通る道（全APIの入口）

```
リクエスト（Cookie: session=トークン）
  │
  ▼ api/routers/*.py の各エンドポイントが Depends(get_current_user) を持つ
api/dependencies.py:get_current_user(request, connection, now)
  │   ├─ get_connection(request)  →  infrastructure/database.py:connect(database_url)   … リクエストごとに接続を開き、終わりに閉じる
  │   └─ get_now()                →  domain/rules.py:get_now_jst()                       … テストでは固定の時刻に差し替わる
  ▼ Cookieからトークンを取り出して渡す
services/auth_service.py:authenticate_session(context, token)
  │   ├─ hash_token(token)                                  … DBにはハッシュだけ保存してある
  │   ├─ repositories/sessions.py:get_session_with_user(connection, token_hash)   … sessions と users を結合して1行取得
  │   ├─ 期限切れ        → セッションを削除して DomainError(401, session_expired)
  │   └─ 無効化済みの利用者 → DomainError(403, user_inactive)
  ▼ 利用者の dict（email, name, role, active）
エンドポイントの引数 user に入る

管理系（/admin/*）はさらに:
api/dependencies.py:require_manager(user) → services/auth_service.py:ensure_manager(user)   … role が manager でなければ DomainError(403, forbidden)
```

- **毎回DBでセッションと利用者を確認する理由:** ロール変更や許可リストからの削除を、次のリクエストから確実に反映するため。

#### 2. ログイン（Google）

```
POST /auth/google  {id_token}
  ▼ api/routers/auth.py:log_in_with_google
  │   app.state.google_verifier（本番は infrastructure/google_id_token.py:verify_google_id_token）と、設定のクライアントIDを渡す
  ▼ services/auth_service.py:login_with_google(context, policy, id_token)
  │   ├─ クライアントID未設定                 → build_login_denied_error()  ─┐
  │   ├─ verifier(id_token, client_id)        … 署名・aud・exp・iss をGoogleの公開鍵で検証。失敗は例外 → build_login_denied_error() ─┤ すべて同じ
  │   ├─ authorize_google_user(connection, claims)                                                                │ 403
  │   │     iss → email_verified → domain/rules.py:is_allowed_email（@gmail.com）→ sub あり                       │ {code: login_denied,
  │   │     → repositories/users.py:get_user（許可リスト・有効か）                                                │  message: 利用できません}
  │   │     → 初回は set_user_google_sub で sub を紐付け／2回目以降は sub 不一致を拒否                            ┘
  │   └─ create_session(context, email, ttl_days)
  │         → repositories/sessions.py:insert_session(SessionRecord(token_hash, email, expires_at))
  ▼ (利用者, トークン)
api/routers/auth.py:_set_session_cookie   … HttpOnly / SameSite=Lax / Secure のCookieにトークンを入れる
  ▼ UserOut（email, name, role, active）を返す
```

- 開発用ログイン（`POST /auth/dev-login`）は、`login_with_dev_email` が「検証」の代わりに「設定で有効か」を確認するだけで、あとの流れは同じ。
- **拒否の理由を `build_login_denied_error(reason, email)` のログにだけ残す理由:** 許可リストにいるかなどを、外から推測されないようにするため。

#### 3. シフトの提出（いちばん大事な流れ・競合制御）

```
POST /shifts  {slot_key, start_time, end_time, note}
  ▼ api/routers/shifts.py:create_shift   … ShiftCreate が形式を検証（時刻 "HH:MM"、枠のキーの日付と種類）。不正なら 422
  ▼ services/shift_service.py:submit_shift(context, request: ShiftRequest)
  │   ├─ _validate_time_order(start, end)                       … 終了が開始以前なら DomainError(422, invalid_time)
  │   └─ with infrastructure/database.py:locked_write_transaction(connection):  ← アドバイザリロック（書き込みロックを先に取る）
  │         ├─ repositories/shifts.py:has_shift(email, slot_key)               … 二重提出 → DomainError(409, already_submitted)
  │         ├─ services/shift_service.py:_raise_if_slot_blocked(context, slot_key, ignore_deadline)  … 以下の判定をまとめて行う
  │         ├─ services/slot_service.py:get_submit_condition / get_slot_occupancy … 現在時刻・営業しない日と、確定人数・上限（変更が無ければ初期値3）
  │         ├─ domain/rules.py:get_block_reason(slot_key, SubmitCondition(now, closed), SlotOccupancy(count, capacity))
  │         │     日曜 → 営業しない日 → 受付前 → 期限後 → 満員 の順に判定。押せるなら None
  │         │     ├─ 満員 → DomainError(409, slot_full, ).add_extra(alternatives=slot_service.find_open_slot_keys(...)) … 別の空き枠を最大3件
  │         │     └─ それ以外 → DomainError(409, slot_blocked).add_extra(reason)
  │         └─ repositories/shifts.py:insert_shift(connection, request, submitted_at_ms)       … 確定。押下時刻はサーバー時刻のミリ秒
  │           （例外が出たら ROLLBACK、正常なら COMMIT）
  └─ repositories/shifts.py:get_shift(shift_id)                                … 利用者名つきで取り直す
  ▼ ShiftOut（201）
```

- **「数える→登録する」が割り込まれない理由:** トランザクションの最初にアドバイザリロック（番号を指定して取る、DB全体で共有のロック）を取るため、同時に来た別のリクエストは、前のトランザクションが終わるまで待つ。6人が同時に上限3人の枠へ提出するテストで、ちょうど3人だけ確定することを確認している（`tests/test_shifts.py::TestConcurrency`）。
- **管理者の手動追加（`POST /admin/shifts`）:** `shift_service.add_shift_as_admin` が対象の利用者を確認したうえで、同じ `submit_shift` を `ignore_deadline=True` で呼ぶ。期限後だけ許可し、満員・日曜・営業しない日は同じく拒否する（判定を1か所に保つため、別の経路を作らない）。

#### 4. 変更・キャンセル

```
PATCH /shifts/{id}  /  DELETE /shifts/{id}
  ▼ api/routers/shifts.py → services/shift_service.py:update_own_shift / cancel_own_shift
  │   with locked_write_transaction:
  │     _check_own_shift_editable(context, own_shift)
  │       ├─ repositories/shifts.py:get_shift         … 無い／他人のシフト → DomainError(404)（存在を教えない）
  │       └─ domain/rules.py:is_past_deadline          … 期限後 → DomainError(409, deadline_passed)
  │     repositories/shifts.py:update_shift / delete_shift
  ▼ 変更後のシフト（200） / 本文なし（204）

管理者の取消（DELETE /admin/shifts/{id}）は、存在確認の _get_existing_shift だけを呼ぶ（本人確認と期限確認は要らないため）。
```

#### 5. 月の枠の一覧（カレンダー表示の元）

```
GET /slots?month=2026-11
  ▼ api/routers/shifts.py:list_slots   … month は正規表現で形式を検証
  ▼ services/slot_service.py:list_month_slots(context, month)
  │   ├─ repositories/shifts.py:list_shifts_in_range(月初, 翌月初)    … その月のシフトを1回で取得し、_count_confirmed_by_slot_key で枠ごとに数える
  │   ├─ get_closed_dates(connection)                                  … 営業しない日
  │   ├─ repositories/capacities.py:get_capacity_overrides(全枠のキー)  … 上限の変更分を1回で取得
  │   └─ 枠ごとに _build_slot_info → domain/rules.py:get_block_reason(...) … 押せない理由（押せるなら null）
  ▼ list[SlotOut]（slot_key, date, kind, capacity, confirmed_count, blocked_reason）
```

- **枠ごとにDBへ行かず、月単位でまとめて取得する理由:** 1か月で約60枠あり、1枠ずつ問い合わせると画面を開くたびに数百回のSQLになるため。
- フロントはこの `blocked_reason` を表示するだけで、押せるかの判定を持たない（判定を `domain/rules.py` の1か所に保つため）。

#### 6. 管理操作

| エンドポイント | サービスの関数 | 読み書きするもの |
| --- | --- | --- |
| `PATCH /admin/slots/{key}` | `slot_service.set_slot_capacity` | トランザクション内で確定人数を確認 → `capacities.upsert_capacity`。確定人数未満は 409 |
| `GET/DELETE /admin/shifts` | `shift_service.list_all_shifts` / `cancel_shift_as_admin` | `shifts` |
| `POST /admin/shifts` | `shift_service.add_shift_as_admin` | `users`（対象の確認）→ `submit_shift` |
| `GET/POST/DELETE /admin/users` | `user_service.list_users` / `add_user` / `remove_user` | `users`（削除は連鎖で、その人の `sessions` と `shifts` も消える）。@gmail.com のみ。店長・管理人は削除不可（管理できる人がいなくなるのを防ぐため。自分自身の削除もこれで防げる） |
| `GET/POST/DELETE /admin/closed-days` | `closed_day_service.*` | `closed_days` |

#### 7. 起動時

```
uvicorn app.main:app → main.py:create_app(settings, google_verifier)
  ├─ config.py:load_settings()                                 … 環境変数から設定
  ├─ infrastructure/database.py:init_db(database_url)          … テーブルが無ければ作る
  ├─ main.py:seed_initial_users(settings)
  │     → services/user_service.py:seed_users(connection, ...) … 最初の管理者・開発用の利用者。いる人は上書きしない
  ├─ app.state.settings / app.state.google_verifier に保存      … 各リクエストが api/dependencies.py 経由で取り出す
  └─ ルーターを登録し、api/error_handlers.py:register_error_handlers(app)
```

### 層の決まりを守る仕組み

`tests/test_architecture.py` が、各ファイルのimportを調べる。

| 層 | importしてはいけないもの |
| --- | --- |
| `domain` | `api` `services` `repositories` `infrastructure` `config` `fastapi` `psycopg` `pydantic` |
| `infrastructure` | `api` `services` `repositories` `fastapi` |
| `repositories` | `api` `services` `domain.rules` `fastapi` `psycopg` |
| `services` | `api` `config` `fastapi` `psycopg` `pydantic` |
| `api` | `repositories` `psycopg` |

- `app/` の直下に置いてよいのは `main.py` と `config.py` だけ。新しい層やファイルを足すときは、このテストの表と、この節を更新する。
- 実際に、リポジトリ層の `base.py` がDBのライブラリ（当時は `sqlite3`）をimportしていたのを、このテストが見つけた。

### テストの置き場所

| 場所 | 何を確認するか |
| --- | --- |
| `tests/domain/` | 受付ルール・メールの判定（純粋な関数。境界の前後） |
| `tests/services/` | サービスをHTTPなしで直接呼ぶ。業務の分岐、トランザクションの取り消し |
| `tests/infrastructure/` | DBの接続・テーブル作成・ロック |
| `tests/test_*.py` | HTTP → API → サービス → DB を通しで確認（ステータス、Cookie、エラーの形、同時実行） |
| `tests/test_architecture.py` | 層の依存の向き |

## 実装状況と動かし方

実装済み: 認証（開発用ログイン・Googleログイン）、セッション、枠の一覧、シフトの提出・変更・キャンセル、
競合制御（上限を超えて確定しない）、シフト表、予想収入（件数と合計時間）、管理API（枠の人数、シフトの取消・手動追加、許可リスト、営業しない日）。

**未実装（未決定事項が残るため）**: メール送信、定期実行（リマインド・不足通知）、カレンダー連携、バックアップ、週次のログ確認、
同時刻の押下から「ランダムで1人」を選ぶ処理。詳しくは [../docs-JA/未決定.md](../docs-JA/未決定.md)。

### DBの準備（初回だけ）

PostgreSQLを起動し、アプリ用とテスト用のデータベースを作る。分ける理由: テストが開発中のデータに影響しないようにするため。テーブルは起動時に自動で作る。

```
createdb -h localhost -U postgres shift
createdb -h localhost -U postgres shift_test
```

### 起動

```
cd backend
SHIFT_DATABASE_URL=postgresql://postgres:<パスワード>@localhost:5432/shift \
SHIFT_DEV_LOGIN=1 SHIFT_SEED_DEV_DATA=1 SHIFT_COOKIE_SECURE=0 uv run uvicorn app.main:app --reload
```

- 仕様書: http://localhost:8000/docs
- フロント(Next.js)から呼ぶときは、Next.jsの `rewrites` で `/api/*` をここへ転送する想定（[../docs-JA/API境界の案.md](../docs-JA/API境界の案.md) の案B）。そのため、このアプリのパスには `/api` を付けていない。外部には直接公開しない。
- テスト: `uv run pytest`（時刻は固定して判定するので、日付に左右されない）。接続先は環境変数 `SHIFT_TEST_DATABASE_URL`（未設定なら `postgresql://localhost:5432/shift_test`）。テストごとに専用のスキーマ（DB内の独立した区画）を作り、終わると消す。

### 環境変数

| 変数 | 既定値 | 内容 |
| --- | --- | --- |
| `SHIFT_DATABASE_URL` | `postgresql://localhost:5432/shift` | PostgreSQLの接続先。パスワードを含むので `.env` に書く |
| `SHIFT_GOOGLE_CLIENT_ID` | 空 | Google Cloudのクライアント ID。空だとGoogleログインは使えない |
| `SHIFT_INITIAL_ADMIN_EMAIL` | 空 | 最初の店長・管理人のメール。許可リストが空でも最初の1人を登録するため |
| `SHIFT_DEV_LOGIN` | `0` | 開発用ログイン（許可リストのメールだけでログイン）。**本番では必ず `0`** |
| `SHIFT_SEED_DEV_DATA` | `0` | 開発用の利用者（フロントのモックと同じ顔ぶれ）を登録する |
| `SHIFT_COOKIE_SECURE` | `1` | CookieにSecureを付ける。http（ローカル）で試すときだけ `0` |
| `SHIFT_SESSION_TTL_DAYS` | `14` | セッションの有効日数 |

`.env` ファイルで渡す場合は、`.env.example` をコピーして `.env` を作り、次のように起動する。バックエンドは指定がないと `.env` を読まない。`.env` は秘密情報が入るためGitに入れない。

```
uv run uvicorn app.main:app --reload --env-file .env
```

### 設計の判断と理由

| 判断 | 理由 |
| --- | --- |
| 層は `api` → `services` → `repositories` → `infrastructure`、`domain` は誰にも依存しない | 理由と決まりは「アーキテクチャ（レイヤード）」に書いた。決まりは `tests/test_architecture.py` で守る |
| DBはPostgreSQL。`psycopg` でSQLを書く（ORMなし） | 約20人の規模でORMは過剰で、書き込みのロックを自分で制御したいため。SQLは `infrastructure/` と `repositories/` に閉じ込めてあり、DBを替えるときの修正箇所が限られる |
| 競合制御は、アドバイザリロックを取る1トランザクション | 「人数を数える→登録する」の間に別のリクエストが割り込めない。行ロックにしないのは、まだ1件も無い枠にはロックする行が無いため。6人が同時に上限3の枠へ提出するテストで、ちょうど3人だけ確定することを確認している |
| セッションはサーバー側（DB）に保存 | 小規模ではDBに持つのが単純で、許可リストからの削除・ロール変更を次のリクエストから確実に反映できる。トークンはハッシュだけ保存する |
| 受付ルールの判定はサーバーで行い `/slots` で結果を返す | 判定を1か所に持ち、フロントの表示とずれないようにする。時刻は日本時間で判定する |
| エラーはすべて `{code, message}` | 同時押下で落ちた場合（`slot_full`、別の空き枠つき）と通常の失敗を、フロントが区別して表示できるようにする |
| キャンセルは `DELETE /shifts/{id}` | キャンセルは確定済みシフトを無くす操作のため（以前の案は PATCH だった） |
| ログイン拒否はすべて同じ応答（403） | 許可リストにいるかなどを外から推測されないようにする（理由はログにだけ残す） |

---
name: run-localserver
description: ローカル開発用に、バックエンド(FastAPI)とフロントエンド(Next.js)の2つのサーバーを起動する手順。サーバーの起動、ローカルでの動作確認を頼まれたときに使う。
disable-model-invocation: false
---

# ローカルサーバーの起動

結論: ターミナルを2つ開き、片方でバックエンド、もう片方でフロントエンドを起動して、ブラウザで http://localhost:3000 を開く。コマンドはPowerShell用。

## 構成

```
ブラウザ ──▶ Next.js（:3000、画面を担当） ──/api/* を転送──▶ FastAPI（:8000、処理とDBを担当）
```

- 2つ起動する理由: 画面と処理が別々のプログラムのため。ポートは、同じPC内でサーバーを区別する番号。
- 転送する理由: `frontend/next.config.ts` の `rewrites`（リクエストを別の宛先へ回す機能）を使うと、ブラウザからは接続先が1つに見える。そのため、CORS（別の接続先との通信を制限するブラウザの仕組みに対し、許可を出す設定）が要らない。

## 手順

### 0. 部品のインストール（初回と、依存パッケージが変わったときだけ）

```powershell
cd C:\Users\sorat\project\partTimeJobCallender\frontend
npm install
```

- 理由: `package.json` に書かれた依存パッケージ（アプリが使う外部の部品）が無いと起動できないため。
- バックエンドは不要。`uv run`（`uv` はPythonの部品と実行環境を管理するツール）が、必要な部品を自動でそろえるため。
- `backend/.env`（環境変数を書くファイル）が無ければ、`backend/.env.example` をコピーして作り、下の「環境変数」の4行の先頭の `#` を外す。理由: `.env` はGitに入れないので、取得した直後は存在しないため。

- PostgreSQLが起動していて、データベース `shift` があること。無ければ `createdb -h localhost -U postgres shift` で作る。理由: アプリはテーブルは作るが、データベースは作らないため。

### 1. ターミナル①: バックエンド（ポート8000）

```powershell
cd C:\Users\sorat\project\partTimeJobCallender\backend
uv run uvicorn app.main:app --reload --env-file .env
```

| 部分 | 意味と理由 |
| --- | --- |
| `cd ...\backend` | `app` と `.env` は `backend` にあるので、必ず `backend` で起動する |
| `uv run` | このプロジェクト用のPython環境で実行する |
| `uvicorn` | FastAPIを動かすWebサーバー |
| `app.main:app` | `app/main.py` の `app` を起動する指定 |
| `--reload` | コードを保存すると自動で再起動する。開発中に手で再起動しなくて済む |
| `--env-file .env` | `backend/.env` の環境変数を読み込む。指定しないと読まれない |

### 2. ターミナル②: フロントエンド（ポート3000）

```powershell
cd C:\Users\sorat\project\partTimeJobCallender\frontend
npm run dev
```

- `npm run dev` は、`package.json` の `dev`（`next dev`）を実行する。
- バックエンドを先に起動する理由: 画面を開いた直後の通信が失敗しにくくなるため。

### 3. 確認

http://localhost:3000 を開き、「バイトとしてログイン」か「店長・管理人としてログイン」を押す。

### 4. 停止

それぞれのターミナルで `Ctrl + C` を押す。

## 環境変数

環境変数は、プログラムの外から渡す設定値。ローカルでは `backend/.env` に書く（理由: 起動のたびに入力しなくて済むため）。読み込む処理は `backend/app/config.py` の `load_settings`。

| 変数 | 設定する理由 |
| --- | --- |
| `SHIFT_DATABASE_URL=postgresql://postgres:<パスワード>@localhost:5432/shift` | PostgreSQLの接続先を指定するため。パスワードは人によって違い、秘密情報なので `.env` にだけ書く |
| `SHIFT_DEV_LOGIN=1` | Googleの設定なしで、メールアドレスだけでログインできるようにするため |
| `SHIFT_SEED_DEV_DATA=1` | 開発用の利用者（`backend/app/main.py` の `DEV_SEED_USERS`）を登録するため。未登録の人はログインできない |
| `SHIFT_COOKIE_SECURE=0` | Cookie（ログイン状態を覚える小さなデータ）の「HTTPS専用」指定を外すため。ローカル環境は暗号化なしの `http` を使う |

- **下の3つ（`SHIFT_DATABASE_URL` 以外）はローカル開発専用。本番では設定しない。** `SHIFT_DEV_LOGIN=1` のままだと、登録済みのメールアドレスを知っている人なら誰でもログインできるため。
- `.env` を書き換えたら、バックエンドを止めて起動し直す。理由: `.env` は起動時に読み込むため。
- 同じ名前の `$env:` がターミナルに残っていると、`.env` よりそちらが優先される。
- フロントの開発用ログインボタンは、`frontend/.env.development` の `NEXT_PUBLIC_DEV_LOGIN=1` で表示される。`npm run dev` が自動で読み込むので、設定は不要。

## Claudeが起動する場合

- 2つのコマンドは、それぞれ別のツール呼び出しで `run_in_background`（裏で動かし続ける指定）を使う。理由: サーバーは自分では終了しないため、通常の実行だと次の作業に進めない。
- バックエンドは `--env-file .env` を付けて起動する。`.env` が無ければ手順0で作る。既にある `.env` は上書きしない。理由: 利用者が入れた値が消えるため。
- 起動後、出力を確認し、http://localhost:8000/docs と http://localhost:3000 が応答することを確かめてから報告する。理由: コマンドを実行しただけでは、起動に成功したか分からないため。

## うまく動かないとき

| 症状 | 対処 |
| --- | --- |
| 画面で通信エラーが出る | バックエンドが動いているか確認する。http://localhost:8000/docs でAPIの一覧が開けば起動している |
| ログインできない | `backend/.env` の値を確認し、`--env-file .env` を付けて起動し直す |
| バックエンドが `connection failed` で起動しない | PostgreSQLが起動しているか、`SHIFT_DATABASE_URL` のパスワードとデータベース名が正しいか確認する |
| ポートが使用中と出る | 以前起動したサーバーが残っていないか確認する。Next.jsは別の番号で起動することがあるので、表示されたURLを開く |

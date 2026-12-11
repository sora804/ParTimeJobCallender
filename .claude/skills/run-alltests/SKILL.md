---
name: run-alltests
description: フロントエンド(Vitest)とバックエンド(pytest)の全テストを実行し、それぞれ何件成功したか、どこでエラーが出たかを報告する。全テストの実行、テスト結果の確認を頼まれたときに使う。
disable-model-invocation: false
---

# 全テストの実行と報告

結論: バックエンドとフロントエンドのテストを、片方が失敗しても必ず両方実行し、側ごとに「成功件数・失敗件数・失敗した場所」を報告する。コマンドはPowerShell用。

## 手順

バックエンドのテストはPostgreSQLを使う。先に起動し、データベース `shift_test` を作り、接続先を環境変数 `SHIFT_TEST_DATABASE_URL`（例: `postgresql://postgres:<パスワード>@localhost:5432/shift_test`）に設定する。理由: 本番と同じDBで確認するため。

### 1. バックエンド（pytest）

```powershell
cd "C:\Users\sorat\project\partTimeJobCallender\backend"
uv run python -m pytest -q --tb=short -rfE
```

| 部分 | 意味と理由 |
| --- | --- |
| `uv run python -m pytest` | このプロジェクト用のPython環境で実行する。`uv run pytest` と書かないのは、パスに空白があると「uv trampoline failed」で起動できないため |
| `-q` | 出力を短くする。末尾の集計行（`N passed, M failed`）を読み取りやすくするため |
| `--tb=short` | 失敗時の経過表示（トレースバック）を短くし、失敗した行だけ分かるようにするため |
| `-rfE` | 末尾に、失敗（f）とエラー（E）のテストを `FAILED ファイル::テスト名` の形で一覧表示する。場所の特定に使う |

### 2. フロントエンド（Vitest）

```powershell
cd "C:\Users\sorat\project\partTimeJobCallender\frontend"
npm test
```

- `npm test` は `package.json` の `test`（`vitest run`）を実行する。`run` は1回実行して終了する指定で、監視モードにならない。
- 末尾の `Tests  N passed | M failed` が件数。`FAIL ファイル > テスト名` が失敗の場所。

### 3. 報告

下の形式で、バックエンドとフロントエンドを別々に書く。

```
## バックエンド（pytest）
- 成功 N件 / 失敗 M件 / （スキップ K件）
- 失敗: backend/tests/test_xxx.py::テスト名 — エラー内容（1行）

## フロントエンド（Vitest）
- 成功 N件 / 失敗 M件
- 失敗: frontend/tests/xxx.test.ts「テスト名」 — エラー内容（1行）
```

- 失敗が0件の側は「失敗なし」と書く。
- 失敗の場所は、ファイル名と行数が分かるものは `ファイル:行数` で書く。理由: そのまま開いて直せるため。
- 件数は、実行結果の集計行の数字をそのまま写す。理由: 推測や再計算でずれるのを防ぐため。

## Claudeが実行する場合

- 2つのコマンドは、前の結果に依存しないので、同じ応答内で並列に呼び出す。理由: 待ち時間が短くなるため。
- どちらかが失敗しても、もう片方の結果を必ず取得する。理由: 報告に両方の件数が必要なため。
- 実行できなかった側（部品未インストールなど）は、成功0件ではなく「実行不可」と理由を書く。`node_modules` が無ければ `npm install` を先に行う。理由: 実行できていないものを「0件成功」と書くと誤解を招くため。
- 失敗の原因が不明なときは、該当テストだけを再実行して詳細を確認してから報告する（例: `uv run python -m pytest tests/test_xxx.py::テスト名`）。
- テストの修正は、依頼されるまで行わない。このスキルの目的は実行と報告のため。

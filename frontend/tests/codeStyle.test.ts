// コードの書き方（CLAUDE.md のルール）のテスト。
// なぜテストにする: 「関数の引数は3つまで」を、手で確認せずに守り続けるため。ESLint の標準ルールでは、
// コンストラクタや関数式も含めて同じ基準で数えられないため、TypeScript の構文解析で数える。

import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import ts from "typescript";
import { describe, expect, it } from "vitest";

/** 関数に許す引数の最大数。CLAUDE.md の「4つ以上の引数の関数は禁止」による。 */
const MAX_FUNCTION_ARGS = 3;

/** 調べるフォルダ（frontend の直下からの相対パス）。 */
const TARGET_DIRS = ["app", "components", "lib", "tests"];

/** 調べるファイルの拡張子。 */
const SOURCE_FILE_PATTERN = /\.tsx?$/;

/** frontend の直下のフォルダ。 */
const FRONTEND_DIR = join(import.meta.dirname, "..");

// 引数が多すぎる関数を探す関数。
// source: string 調べるTypeScriptのソースコード。
// 戻り値: string[] 違反した関数の「行番号:名前」。名前の無い関数は "(anonymous)"。
export function findFunctionsWithTooManyArgs(source: string): string[] {
  // ブロック: ソースを構文解析する
  const sourceFile = ts.createSourceFile("source.tsx", source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const violations: string[] = [];

  // 関数の形をした要素が引数の上限を超えていたら、違反として記録する関数。
  // node: ts.Node 調べる構文木の要素。
  const recordViolation = (node: ts.Node): void => {
    // ブロック: 関数の形をしたものだけを数える（this 引数は型注釈なので数えない）
    if (!ts.isFunctionLike(node) || !("parameters" in node)) return;
    const argCount = node.parameters.filter((parameter) => parameter.name.getText(sourceFile) !== "this").length;
    if (argCount <= MAX_FUNCTION_ARGS) return;

    // ブロック: 行番号と名前を記録する
    const line = sourceFile.getLineAndCharacterOfPosition(node.getStart(sourceFile)).line + 1;
    const name = node.name?.getText(sourceFile) ?? "(anonymous)";
    violations.push(`${line}:${name}`);
  };

  // 構文木をたどり、すべての要素を調べる関数。
  // node: ts.Node たどり始める構文木の要素。
  const visitNode = (node: ts.Node): void => {
    recordViolation(node);
    ts.forEachChild(node, visitNode);
  };
  visitNode(sourceFile);
  return violations;
}

// フォルダの中のTypeScriptファイルを、下の階層まですべて集める関数。
// directory: string 調べるフォルダの絶対パス。
// 戻り値: string[] ファイルの絶対パス。
function listSourceFiles(directory: string): string[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const entryPath = join(directory, entry.name);
    if (entry.isDirectory()) return listSourceFiles(entryPath);
    return SOURCE_FILE_PATTERN.test(entry.name) ? [entryPath] : [];
  });
}

describe("findFunctionsWithTooManyArgs", () => {
  it("引数が3つなら違反にならない", () => {
    expect(findFunctionsWithTooManyArgs("function f(a: number, b: number, c: number) {}")).toEqual([]);
  });

  it("引数が4つの関数宣言は違反になる", () => {
    expect(findFunctionsWithTooManyArgs("function f(a: number, b: number, c: number, d: number) {}")).toEqual(["1:f"]);
  });

  it("アロー関数・コンストラクタ・残余引数も数える", () => {
    const source = [
      "const g = (a: number, b: number, c: number, d: number) => a;",
      "class C { constructor(a: number, b: number, c: number, d: number) {} }",
      "function h(a: number, b: number, c: number, ...rest: number[]) {}",
    ].join("\n");
    expect(findFunctionsWithTooManyArgs(source)).toEqual(["1:(anonymous)", "2:(anonymous)", "3:h"]);
  });

  it("this の型注釈は数えない", () => {
    expect(findFunctionsWithTooManyArgs("function f(this: Window, a: number, b: number, c: number) {}")).toEqual([]);
  });
});

describe("frontend の全関数", () => {
  it("引数が3つまでになっている", () => {
    const violations = TARGET_DIRS.flatMap((targetDir) => listSourceFiles(join(FRONTEND_DIR, targetDir))).flatMap(
      (filePath) =>
        findFunctionsWithTooManyArgs(readFileSync(filePath, "utf-8")).map(
          (violation) => `${relative(FRONTEND_DIR, filePath)}:${violation}`,
        ),
    );
    expect(violations).toEqual([]);
  });
});

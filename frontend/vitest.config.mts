// 単体テストの設定。
// なぜVitest: TypeScriptとESMをそのまま扱え、設定が少ないため。
// なぜaliasを書く: コード側の `@/` import（tsconfigのpaths）をテストでも解決するため。
// なぜ .mts: package.json が CommonJS 扱いのため、ESM構文の設定は .mts にして警告を避ける。
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    alias: [{ find: /^@\//, replacement: `${import.meta.dirname}/` }],
  },
  test: {
    include: ["lib/**/*.test.{ts,tsx}", "components/**/*.test.tsx", "tests/**/*.test.{ts,tsx}"],
    setupFiles: ["tests/setup.tsx"],
  },
});

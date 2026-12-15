import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

// TypeScript 7 has no compiler API yet, so `typescript` in package.json is an alias for TypeScript 6
// (what typescript-eslint loads) and `@typescript/native` is TypeScript 7 (what `tsc` and `next build` run).
export default defineConfig([
  ...nextVitals,
  ...nextTs,
  {
    rules: {
      // A leading underscore marks a value left out on purpose, as in `const { id: _id, ...row } = w`.
      "@typescript-eslint/no-unused-vars": ["warn", { argsIgnorePattern: "^_", varsIgnorePattern: "^_", destructuredArrayIgnorePattern: "^_" }],
    },
  },
  {
    // The root layout's <head> loads the fonts for every page; this rule is for the Pages Router's _document.
    files: ["app/layout.tsx"],
    rules: { "@next/next/no-page-custom-font": "off" },
  },
  globalIgnores([".next/**", "out/**", "build/**", "next-env.d.ts", "data/private/**", "design/**"]),
]);

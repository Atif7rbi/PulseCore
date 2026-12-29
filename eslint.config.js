import js from "@eslint/js";
import ts from "typescript-eslint";
export default [
  {
    ignores: [
      "dist/**",
      "review/**",
      "coverage/**",
      "test-results/**",
      "playwright-report/**",
    ],
  },
  js.configs.recommended,
  {
    files: ["public/push-worker.js"],
    languageOptions: { globals: { self: "readonly", URL: "readonly" } },
  },
  ...ts.configs.recommended,
];

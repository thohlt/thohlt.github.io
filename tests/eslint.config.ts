import js from "@eslint/js";
import { defineConfig, globalIgnores } from "eslint/config";
import compat from "eslint-plugin-compat";
import playwright from "eslint-plugin-playwright";
import typescript from "typescript-eslint";

const UNSUPPORTED = ["toSorted", "toReversed", "toSpliced", "with", "findLast", "findLastIndex", "at"];

export default defineConfig([
  globalIgnores(["ts/js/fuse-*", "static/", "public/", "tests/node_modules/", "tests/report/", "tests/comparison/"]),
  js.configs.recommended,
  typescript.configs.recommendedTypeChecked,
  {
    languageOptions: { parserOptions: { projectService: true } },
    rules: {
      "arrow-body-style": "error",
      complexity: ["error", 10],
      eqeqeq: "error",
      "max-depth": ["error", 3],
      "max-params": ["error", 4],
      "no-empty": ["error", { allowEmptyCatch: true }],
      "no-implicit-coercion": "error",
      "no-nested-ternary": "error",
      "no-var": "error",
      "object-shorthand": "error",
      "prefer-const": "error",
      "prefer-template": "error",
      // Listeners may be async.
      "@typescript-eslint/no-misused-promises": ["error", { checksVoidReturn: { arguments: false } }],
      "@typescript-eslint/no-unused-vars": ["error", { ignoreRestSiblings: true }],
    },
  },
  {
    files: ["ts/**"],
    extends: [compat.configs["flat/recommended"]],
    settings: { browserslistOpts: { config: false }, browsers: ["chrome >= 90", "edge >= 90", "firefox >= 98", "safari >= 15.4", "ios_saf >= 15.4"] },
    rules: {
      "compat/compat": "error",
      "no-console": "error",
      "no-restricted-properties": ["error", ...["innerHTML", "outerHTML", "insertAdjacentHTML"].map((property) => ({ property, message: "Build nodes instead: this can run injected code." }))],
      "no-restricted-syntax": ["error", ...UNSUPPORTED.map((name) => ({ selector: `CallExpression[callee.property.name="${name}"]`, message: `.${name}() is missing in supported browsers.` }))],
    },
  },
  {
    files: ["tests/**/*.spec.ts"],
    extends: [playwright.configs["flat/recommended"]],
    rules: {
      "playwright/no-conditional-in-test": "off",
      "playwright/no-networkidle": "off",
      "playwright/no-skipped-test": "off",
      // Tests that replace a method of the browser call the original one with apply().
      "@typescript-eslint/unbound-method": "off",
    },
  },
]);

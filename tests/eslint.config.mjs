import js from "@eslint/js";
import compat from "eslint-plugin-compat";
import playwright from "eslint-plugin-playwright";
import globals from "globals";

const UNSUPPORTED = ["toSorted", "toReversed", "toSpliced", "with", "findLast", "findLastIndex", "at"];

export default [
  { ignores: ["static/js/fuse-*", "public/", "tests/node_modules/", "tests/report/", "tests/comparison/"] },
  js.configs.recommended,
  {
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
    },
  },
  {
    files: ["static/js/**", "static/sw.js"],
    ...compat.configs["flat/recommended"],
    languageOptions: { globals: globals.browser },
    settings: { browserslistOpts: { config: false }, browsers: ["chrome >= 90", "edge >= 90", "firefox >= 98", "safari >= 15.4", "ios_saf >= 15.4"] },
    rules: {
      "compat/compat": "error",
      "no-console": "error",
      "no-restricted-properties": ["error", ...["innerHTML", "outerHTML", "insertAdjacentHTML"].map((property) => ({ property, message: "Build nodes instead: this can run injected code." }))],
      "no-restricted-syntax": ["error", ...UNSUPPORTED.map((name) => ({ selector: `CallExpression[callee.property.name="${name}"]`, message: `.${name}() is missing in supported browsers.` }))],
    },
  },
  { files: ["static/sw.js"], languageOptions: { globals: globals.serviceworker } },
  { files: ["private-photos/**"], languageOptions: { globals: globals.node } },
  { files: ["tests/**"], languageOptions: { globals: { ...globals.node, ...globals.browser } } },
  {
    files: ["tests/**/*.spec.mjs"],
    ...playwright.configs["flat/recommended"],
    rules: {
      ...playwright.configs["flat/recommended"].rules,
      "playwright/no-conditional-in-test": "off",
      "playwright/no-networkidle": "off",
      "playwright/no-skipped-test": "off",
    },
  },
];

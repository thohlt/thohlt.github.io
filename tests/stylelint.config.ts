import { exceptionsIn } from "./baseline.ts";

const ignoreProperties: Record<string, string[]> = {};
for (const name of exceptionsIn("css.properties.")) {
  const [property = "", value] = name.split(".");
  ignoreProperties[property] ??= [];
  if (value !== undefined) ignoreProperties[property].push(value);
}

export default {
  extends: ["stylelint-config-recommended-scss"],
  plugins: ["stylelint-plugin-use-baseline"],
  rules: {
    "at-rule-disallowed-list": [["supports"], { message: "Use only what is widely available, without a fallback." }],
    "media-feature-range-notation": "context",
    "plugin/use-baseline": [true, {
      ignoreAtRules: [...exceptionsIn("css.at-rules."), "mixin"],
      ignoreProperties,
      ignoreSelectors: exceptionsIn("css.selectors."),
    }],
    "selector-max-id": 0,
  },
};

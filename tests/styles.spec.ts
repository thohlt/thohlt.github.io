import { readFileSync, readdirSync } from "node:fs";
import type { Page } from "@playwright/test";
import { expect, test } from "@playwright/test";
import { textOf } from "./helpers.ts";
import { PUBLIC, paths } from "./site.ts";

test.skip(() => test.info().project.name !== "chrome-desktop", "the styles are the same in every browser");

const files = readdirSync(PUBLIC).filter((name) => name.endsWith(".css"));
const styles = files.map((name) => ({ name, css: readFileSync(`${PUBLIC}/${name}`, "utf8").replace("\uFEFF", "") }));

// States such as :hover and boxes such as ::before do not show whether the page has the element.
const elementsStyledBy = (page: Page, text: string): Promise<string[]> => page.evaluate((source) => {
  const sheet = new CSSStyleSheet();
  sheet.replaceSync(source);
  const selectors = (rules: CSSRuleList): string[] => [...rules].flatMap((rule) => [
    ...rule instanceof CSSStyleRule ? [rule.selectorText] : [],
    ...rule instanceof CSSGroupingRule || rule instanceof CSSStyleRule ? selectors(rule.cssRules) : [],
  ]);
  return selectors(sheet.cssRules)
    .map((selector) => selector.replaceAll(/::[\w-]+|:(?:hover|focus-visible|active|popover-open)/gu, ""))
    .filter((selector) => CSS.supports(`selector(${selector})`) && document.querySelector(selector) !== null);
}, text);

for (const path of paths) {
  test(`${path} has the styles for everything on it`, async ({ page }) => {
    await page.goto(path);
    const included = await textOf(page.locator("style").first());
    for (const { name, css } of styles.filter((file) => !included.includes(file.css))) {
      expect(await elementsStyledBy(page, css), `${name} is missing in the block "styles"`).toEqual([]);
    }
  });
}

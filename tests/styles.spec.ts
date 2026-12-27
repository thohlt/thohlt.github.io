import { readFileSync, readdirSync } from "node:fs";
import type { Page } from "@playwright/test";
import { expect, test } from "@playwright/test";
import { PUBLIC, paths } from "./site.ts";

test.skip(() => test.info().project.name !== "chrome-desktop", "the styles are the same in every browser");

const files = readdirSync(PUBLIC).filter((name) => name.endsWith(".css"));
const css = Object.fromEntries(files.map((name) => [name, readFileSync(`${PUBLIC}/${name}`, "utf8").replace("\uFEFF", "")]));

// States such as :hover and boxes such as ::before do not show whether the page has the element.
const elementsStyledBy = (page: Page, text: string) => page.evaluate((source) => {
  const sheet = new CSSStyleSheet();
  sheet.replaceSync(source);
  const selectors = (rules: CSSRuleList): string[] => [...rules as Iterable<Partial<CSSStyleRule>>].flatMap((rule) => [rule.selectorText ?? [], rule.cssRules ? selectors(rule.cssRules) : []].flat());
  return selectors(sheet.cssRules)
    .map((selector) => selector.replace(/::[\w-]+|:(?:hover|focus-visible|active|popover-open)/g, ""))
    .filter((selector) => CSS.supports(`selector(${selector})`) && document.querySelector(selector));
}, text);

for (const path of paths) {
  test(`${path} has the styles for everything on it`, async ({ page }) => {
    await page.goto(path);
    const included = await page.locator("style").first().textContent();
    for (const name of files.filter((file) => !included!.includes(css[file]!))) {
      expect(await elementsStyledBy(page, css[name]!), `${name} is missing in the block "styles"`).toEqual([]);
    }
  });
}

import AxeBuilder from "@axe-core/playwright";
import { type Page, expect, test } from "@playwright/test";
import { POST, asApp } from "./helpers.ts";
import { paths } from "./site.ts";

test.skip(({ browserName }) => browserName !== "chromium", "axe gives the same result in every engine");

const findProblems = async (page: Page): Promise<string[]> => {
  const { violations } = await new AxeBuilder({ page }).options({ rules: { "target-size": { enabled: true } } }).analyze();
  return violations.map(({ id, nodes }) => `${id}: ${nodes.map(({ target }) => target).join(", ")}`);
};

for (const path of paths) {
  for (const colorScheme of ["light", "dark"] as const) {
    test(`${path} is accessible in ${colorScheme} mode`, async ({ page }) => {
      await page.emulateMedia({ colorScheme });
      await page.goto(path);
      expect(await findProblems(page)).toEqual([]);
    });
  }
}

for (const path of ["/", POST, "/app/"]) {
  for (const colorScheme of ["light", "dark"] as const) {
    test(`${path} is accessible in the app in ${colorScheme} mode`, async ({ page }) => {
      await page.addInitScript(asApp);
      await page.emulateMedia({ colorScheme });
      await page.goto(path);
      expect(await findProblems(page)).toEqual([]);
    });
  }
}

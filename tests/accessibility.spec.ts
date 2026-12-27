import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { paths } from "./site.ts";

test.skip(({ browserName }) => browserName !== "chromium", "axe gives the same result in every engine");

for (const path of paths) {
  for (const colorScheme of ["light", "dark"] as const) {
    test(`${path} is accessible in ${colorScheme} mode`, async ({ page }) => {
      await page.emulateMedia({ colorScheme });
      await page.goto(path);
      const { violations } = await new AxeBuilder({ page }).options({ rules: { "target-size": { enabled: true } } }).analyze();
      expect(violations.map(({ id, nodes }) => `${id}: ${nodes.map(({ target }) => target).join(", ")}`)).toEqual([]);
    });
  }
}

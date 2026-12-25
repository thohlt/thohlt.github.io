import { expect, test } from "@playwright/test";
import { paths } from "./site.mjs";

const loadAllImages = (page) => page.evaluate(() => Promise.all([...document.images].map((image) => {
  image.loading = "eager";
  return image.decode().catch(() => {});
})));

for (const colorScheme of ["light", "dark"]) {
  test.describe(colorScheme, () => {
    test.use({ colorScheme });

    for (const path of paths) {
      test(path, async ({ page }) => {
        await page.goto(path);
        await loadAllImages(page);
        await expect(page).toHaveScreenshot(`${path.replace(/\W+/g, "-")}${colorScheme}.png`, { fullPage: true });
      });
    }

    test("theme menu", async ({ page }) => {
      await page.goto("/");
      await page.locator(".theme-button").click();
      await expect(page).toHaveScreenshot(`theme-menu-${colorScheme}.png`);
    });

    test("photo viewer", async ({ page }) => {
      await page.goto("/photography/");
      await page.locator(".gallery a").first().click();
      await loadAllImages(page);
      await expect(page).toHaveScreenshot(`photo-viewer-${colorScheme}.png`);
    });
  });
}

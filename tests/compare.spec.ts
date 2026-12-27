import type { Page } from "@playwright/test";
import { expect, test } from "@playwright/test";
import { paths } from "./site.ts";

const loadAllImages = (page: Page): Promise<void> => page.evaluate(async () => {
  await Promise.allSettled([...document.images].map((image) => {
    image.loading = "eager";
    return image.decode();
  }));
});

for (const colorScheme of ["light", "dark"] as const) {
  test.describe(colorScheme, () => {
    test.use({ colorScheme });

    for (const path of paths) {
      test(path, async ({ page }) => {
        await page.goto(path);
        await loadAllImages(page);
        await expect(page).toHaveScreenshot(`${path.replaceAll(/\W+/gu, "-")}${colorScheme}.png`, { fullPage: true });
      });
    }

    test("theme menu", async ({ page }) => {
      await page.goto("/");
      await page.locator(".theme-button").click();
      await expect(page).toHaveScreenshot(`theme-menu-${colorScheme}.png`);
    });

    test("photo viewer", async ({ page }) => {
      // The old address, because the version before may not have the new one.
      await page.goto("/photography/");
      await page.locator(".gallery a").first().click();
      await loadAllImages(page);
      await expect(page).toHaveScreenshot(`photo-viewer-${colorScheme}.png`);
    });
  });
}

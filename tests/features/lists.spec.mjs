import { expect, test } from "../helpers.mjs";

for (const [path, headings, entry] of [
  ["/uses/", ["Computer", "Devices", "Software"], /^\S.*: \S/],
  ["/favorites/", ["Movies", "TV series", "Anime"], /^\S.* \(\d{4}(–(\d{4})?)?\)$/],
]) {
  test(`${path} has a list below each heading, with complete entries`, async ({ page }) => {
    await page.goto(path);
    await expect(page.locator(".prose h2")).toHaveText(headings);
    await expect(page.locator(".prose h2 + ul")).toHaveCount(headings.length);
    for (const text of await page.locator(".prose li").allTextContents()) expect(text.trim()).toMatch(entry);
  });
}

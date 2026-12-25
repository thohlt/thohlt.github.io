import { expect, test } from "../helpers.mjs";

test("Favorites has a list below each heading, with names and years", async ({ page }) => {
  await page.goto("/favorites/");
  await expect(page.locator(".prose h2")).toHaveText(["Movies", "TV series", "Anime"]);
  await expect(page.locator(".prose h2 + ul")).toHaveCount(3);
  for (const text of await page.locator(".prose li").allTextContents()) expect(text.trim()).toMatch(/^\S.* \(\d{4}(–(\d{4})?)?\)$/);
});

test("Uses has a table below each heading, with the columns lined up and no empty cell", async ({ page }) => {
  await page.goto("/uses/");
  await expect(page.locator(".prose h2")).toHaveText(["Computer", "Devices", "Software"]);
  await expect(page.locator(".prose h2 + table")).toHaveCount(3);
  for (const text of await page.locator("td").allTextContents()) expect(text.trim()).not.toBe("");
  const lefts = await page.locator("th:last-child").evaluateAll((cells) => cells.map((cell) => Math.round(cell.getBoundingClientRect().left)));
  expect(new Set(lefts).size).toBe(1);
});

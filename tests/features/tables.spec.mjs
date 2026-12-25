import { expect, test } from "../helpers.mjs";

for (const [path, headings] of [
  ["/uses/", ["Computer", "Devices", "Software"]],
  ["/favorites/", ["Movies", "TV series", "Anime"]],
]) {
  test(`${path} has a table below each heading, with the columns lined up and no empty cell`, async ({ page }) => {
    await page.goto(path);
    await expect(page.locator(".prose h2")).toHaveText(headings);
    await expect(page.locator(".prose h2 + table")).toHaveCount(headings.length);
    for (const text of await page.locator("td").allTextContents()) expect(text.trim()).not.toBe("");
    const lefts = await page.locator("th:last-child").evaluateAll((cells) => cells.map((cell) => Math.round(cell.getBoundingClientRect().left)));
    expect(new Set(lefts).size).toBe(1);
  });
}

test("Favorites shows the years on one line at the right edge", async ({ page }) => {
  await page.goto("/favorites/");
  const years = await page.locator("td:last-child").evaluateAll((cells) => cells.map((cell) => {
    const range = document.createRange();
    range.selectNodeContents(cell);
    return { gap: cell.closest(".prose").getBoundingClientRect().right - range.getBoundingClientRect().right, lines: range.getClientRects().length };
  }));
  for (const { gap, lines } of years) {
    expect(gap).toBeLessThan(2);
    expect(lines).toBe(1);
  }
});

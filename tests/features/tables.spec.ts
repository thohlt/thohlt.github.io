import { box, expect, test } from "../helpers.ts";

for (const [path, headings] of [
  ["/uses/", ["Computer", "Other devices", "Desktop", "Mobile"]],
  ["/favorites/", ["Movies", "TV shows", "Shows", "Movies"]],
] as const) {
  test(`${path} has its tables directly below their headings, with the columns lined up and no empty cell`, async ({ page }) => {
    await page.goto(path);
    expect(await page.locator(".prose table").evaluateAll((tables) => tables.map((table) => table.previousElementSibling?.textContent.trim()))).toEqual(headings);
    for (const text of await page.locator("td").allTextContents()) expect(text.trim()).not.toBe("");
    const lefts = await page.locator("th:last-child").evaluateAll((cells) => cells.map((cell) => Math.round(cell.getBoundingClientRect().left)));
    expect(new Set(lefts).size).toBe(1);
  });
}

test("Favorites shows the years on one line at the right edge", async ({ page }) => {
  await page.goto("/favorites/");
  const { right } = await box(page.locator(".prose"));
  const years = await page.locator("td:last-child").evaluateAll((cells) => cells.map((cell) => {
    const range = document.createRange();
    range.selectNodeContents(cell);
    return { end: range.getBoundingClientRect().right, lines: range.getClientRects().length };
  }));
  for (const { end, lines } of years) {
    expect(right - end).toBeLessThan(2);
    expect(lines).toBe(1);
  }
});

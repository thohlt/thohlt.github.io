import { box, expect, test } from "../helpers.mjs";

const photos = (page) => page.locator(".recent-photos a");

test("shows the newest post", async ({ page }) => {
  await page.goto("/blog/");
  const newest = await page.locator(".post-summary a").first().getAttribute("href");
  await page.goto("/");
  await expect(page.locator(".post-summary")).toHaveCount(1);
  await expect(page.locator(".post-summary a")).toHaveAttribute("href", newest);
});

test("links to all posts and all photos, with their number", async ({ page }) => {
  await page.goto("/photography/");
  const count = await page.locator(".gallery a").count();
  await page.goto("/");
  const more = page.locator(".preview-more");
  await expect(more.first()).toHaveAttribute("href", /\/blog\/$/);
  await expect(more.last()).toHaveAttribute("href", /\/photography\/$/);
  await expect(more.last()).toHaveText(`All ${count} photos`);
});

test("shows three photos with their place", async ({ page }) => {
  await page.goto("/");
  await expect(photos(page)).toHaveCount(3);
  for (const text of await photos(page).allTextContents()) expect(text.trim()).toMatch(/^\S.*, \S/);
  await expect.poll(() => photos(page).locator("img").evaluateAll((images) => images.every(({ naturalWidth }) => naturalWidth > 0))).toBe(true);
});

test("a photo opens large in the gallery", async ({ page }) => {
  await page.goto("/");
  const place = (await photos(page).first().textContent()).trim();
  await photos(page).first().click();
  await expect(page).toHaveURL(/\/photography\/#\d+$/);
  await expect(page.locator("#lightbox")).toBeVisible();
  await expect(page.locator("#lightbox figcaption")).toContainText(place);
});

for (const [name, width, isStacked] of [["on phones the first photo is above the other two", 390, true], ["on larger screens the photos are in a row", 1280, false]]) {
  test(name, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await page.goto("/");
    const [first, second, third] = [await box(photos(page).nth(0)), await box(photos(page).nth(1)), await box(photos(page).nth(2))];
    expect(second.top >= first.bottom).toBe(isStacked);
    expect(third.top).toBe(second.top);
  });
}

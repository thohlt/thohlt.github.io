import { POST, expect, styleOf, test } from "../helpers.mjs";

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

test("shows the three newest photos with their place", async ({ page }) => {
  await page.goto("/photography/");
  const newest = await page.locator(".gallery a").evaluateAll((all) => all.slice(0, 3).map(({ id }) => `#${id}`));
  await page.goto("/");
  expect(await photos(page).evaluateAll((all) => all.map(({ hash }) => hash))).toEqual(newest);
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
    // Their bounding boxes also depend on how far each one is turned.
    const [first, second, third] = await page.locator(".recent-photos li").evaluateAll((all) => all.map(({ offsetTop: top, offsetHeight: height }) => ({ top, bottom: top + height })));
    expect(second.top >= first.bottom).toBe(isStacked);
    expect(third.top).toBe(second.top);
  });
}

for (const [path, text] of [["/", ".prose p"], ["/", ".post-summary a"], ["/uses/", ".prose td"], ["/favorites/", ".prose td"]]) {
  test(`${text} on ${path} is as large as the text of a post`, async ({ page }) => {
    await page.goto(POST);
    const size = await styleOf(page.locator("article p").first(), "font-size");
    await page.goto(path);
    await expect(page.locator(text).first()).toHaveCSS("font-size", size);
  });
}

import type { Page } from "@playwright/test";
import { POST, deviceFor, expect, styleOf, test } from "../helpers.ts";

type Edges = Record<"top" | "bottom", number>;

const photos = (page: Page) => page.locator(".recent-photos a");

test("shows the three newest photos with their place", async ({ page }) => {
  await page.goto("/photography/");
  const newest = await page.locator(".gallery a").evaluateAll((all) => all.slice(0, 3).map(({ id }) => `#${id}`));
  await page.goto("/");
  expect(await photos(page).evaluateAll((all: HTMLAnchorElement[]) => all.map(({ hash }) => hash))).toEqual(newest);
  for (const text of await photos(page).allTextContents()) expect(text.trim()).toMatch(/^\S.*, \S/);
  await expect.poll(() => photos(page).locator("img").evaluateAll((images: HTMLImageElement[]) => images.every(({ naturalWidth }) => naturalWidth > 0))).toBe(true);
});

test("a photo opens large in the gallery", async ({ page }) => {
  await page.goto("/");
  const place = (await photos(page).first().textContent())!.trim();
  await photos(page).first().click();
  await expect(page).toHaveURL(/\/photography\/#\d+$/);
  await expect(page.locator("#lightbox")).toBeVisible();
  await expect(page.locator("#lightbox figcaption")).toContainText(place);
});

for (const [name, width, isStacked] of [["on phones the first photo is above the other two", 390, true], ["on larger screens the photos are in a row", 1280, false]] as const) {
  test(`${name} ${deviceFor({ width })}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await page.goto("/");
    // Their bounding boxes also depend on how far each one is turned.
    const [first, second, third] = await page.locator(".recent-photos li").evaluateAll((all: HTMLElement[]) => all.map(({ offsetTop: top, offsetHeight: height }) => ({ top, bottom: top + height }))) as [Edges, Edges, Edges];
    expect(second.top >= first.bottom).toBe(isStacked);
    expect(third.top).toBe(second.top);
  });
}

for (const [path, text] of [["/", ".prose p"], ["/", ".post-summary a"], ["/uses/", ".prose td"], ["/favorites/", ".prose td"]] as const) {
  test(`${text} on ${path} is as large as the text of a post`, async ({ page }) => {
    await page.goto(POST);
    const size = await styleOf(page.locator("article p").first(), "font-size");
    await page.goto(path);
    await expect(page.locator(text).first()).toHaveCSS("font-size", size);
  });
}

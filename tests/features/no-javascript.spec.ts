import type { Page } from "@playwright/test";
import { POST, POST_WITH_IMAGES, expect, test } from "../helpers.ts";

test.use({ javaScriptEnabled: false });

const isShown = (page: Page, selector: string): Promise<boolean> => page.locator(selector).first().isVisible();

test("posts are complete, with open contents and no dead controls", async ({ page }) => {
  await page.goto(POST);
  expect(await isShown(page, "article")).toBe(true);
  expect(await isShown(page, ".toc a")).toBe(true);
  expect(await isShown(page, ".theme-button")).toBe(false);
  await expect(page.locator(".copy-button")).toHaveCount(0);
});

test("images and photos link to their large version", async ({ page }) => {
  await page.goto(POST_WITH_IMAGES);
  await expect(page.locator(".post-image").first()).toHaveAttribute("href", /\.webp$/u);
  await page.goto("/photography/");
  await expect(page.locator(".gallery a").first()).toHaveAttribute("href", /\.webp$/iu);
  expect(await isShown(page, ".gallery-filter")).toBe(false);
  expect(await isShown(page, ".gallery-note")).toBe(true);
});

test("search goes to DuckDuckGo, limited to this site", async ({ page }) => {
  await page.goto("/search/");
  await expect(page.locator(".search form")).toHaveAttribute("action", "https://duckduckgo.com/");
  await expect(page.locator('input[name="sites"]')).toHaveAttribute("value", new URL(page.url()).host);
  expect(await isShown(page, 'input[type="submit"]')).toBe(true);
  expect(await isShown(page, ".search-hint .no-js")).toBe(true);
  expect(await isShown(page, ".search-hint .requires-js")).toBe(false);
});

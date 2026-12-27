import type { Locator, Page } from "@playwright/test";
import { POST, createSignal, expect, test } from "../helpers.ts";

const input = (page: Page): Locator => page.locator("#search-input");
const results = (page: Page): Locator => page.locator(".search-results > li");
const status = (page: Page): Locator => page.locator(".search-status");

test("finds a post despite a typo and marks the match @desktop", async ({ page }) => {
  await page.goto("/search/");
  await input(page).fill("privcy");
  await expect(page.locator(".search-results")).toContainText(/privacy/iu);
  await expect(page.locator(".search-results mark").first()).toHaveText(/privacy/iu);
});

test("best match comes first, with its type, title and description @desktop", async ({ page }) => {
  await page.goto("/search/");
  await input(page).fill("NixOS LUKS");
  const first = results(page).first();
  await expect(first.locator(".search-kind")).toHaveText("Blog post");
  await expect(first.locator("h2 a")).toHaveAttribute("href", new RegExp(`${POST}$`, "u"));
  await expect(first.locator("p").first()).toContainText("disk encryption");
  await expect(status(page)).toHaveText(/^\d+ results? for “NixOS LUKS”, best match first$/u);
});

test("results contain every word of the query @desktop", async ({ page }) => {
  await page.goto("/search/");
  await input(page).fill("NixOS");
  await expect(results(page).first()).toBeVisible();
  const withOneWord = await results(page).count();
  await input(page).fill("NixOS photos");
  await expect(status(page)).toContainText("photos");
  expect(await results(page).count()).toBeLessThan(withOneWord);
});

test("a match in the text only shows an excerpt @desktop", async ({ page }) => {
  await page.goto("/search/");
  await input(page).fill("cookies");
  await expect(page.locator(".search-excerpt mark").first()).toHaveText(/cookies/iu);
  await expect(page.locator(".search-kind").first()).toHaveText("Page");
});

test("says when nothing is found, and clears with the field @desktop", async ({ page }) => {
  await page.goto("/search/");
  await input(page).fill("qqqqzzzz");
  await expect(status(page)).toHaveText("Nothing found for “qqqqzzzz”. Try a shorter or different word.");
  await expect(results(page)).toHaveCount(0);
  await input(page).fill("");
  await expect(status(page)).toHaveText("");
  expect(new URL(page.url()).search).toBe("");
});

test("query is kept in the address and restored from it @desktop", async ({ page }) => {
  await page.goto("/search/");
  await input(page).fill("custom email");
  await expect(results(page).first()).toBeVisible();
  expect(new URL(page.url()).searchParams.get("q")).toBe("custom email");
  await page.reload();
  await expect(input(page)).toHaveValue("custom email");
  await expect(results(page).first()).toBeVisible();
});

test("text typed while the search still loads is kept @desktop", async ({ page }) => {
  const loaded = createSignal();
  await page.route("**/search_index*", async (route) => {
    await loaded.given;
    await route.continue();
  });
  await page.goto("/search/", { waitUntil: "domcontentloaded" });
  await input(page).focus();
  await page.keyboard.type("privacy");
  loaded.give();
  await expect(results(page).first()).toBeVisible();
  await expect(input(page)).toHaveValue("privacy");
});

test("Enter moves to the first result @desktop", async ({ page }) => {
  await page.goto("/search/?q=email");
  await expect(results(page).first()).toBeVisible();
  await input(page).press("Enter");
  await expect(results(page).first().locator("a")).toBeFocused();
  await expect(page).toHaveURL(/\/search\/\?q=email$/u);
});

test("query markup is shown as text @desktop", async ({ page }) => {
  await page.goto(`/search/?q=${encodeURIComponent("<img src=x onerror=alert(1)>")}`);
  await expect(status(page)).toContainText("<img src=x onerror=alert(1)>");
  await expect(page.locator(".search img")).toHaveCount(0);
});

test.describe("slash key", () => {
  test("opens the search from any page and focuses the field @desktop", async ({ page }) => {
    // Safari 15 ignores a navigation in the same moment as the load event.
    await page.goto("/blog/", { waitUntil: "networkidle" });
    await page.keyboard.press("/");
    await expect(page).toHaveURL(/\/search\/$/u);
    await page.locator("h1").click();
    await page.keyboard.press("/");
    await expect(input(page)).toBeFocused();
    await expect(input(page)).toHaveValue("");
  });

  test("types a slash in the field and leaves shortcuts alone @desktop", async ({ page }) => {
    await page.goto("/search/");
    await input(page).focus();
    await page.keyboard.type("a/b");
    await expect(input(page)).toHaveValue("a/b");

    await page.goto("/blog/");
    await page.keyboard.press("Control+/");
    await expect(page).toHaveURL(/\/blog\/$/u);
  });
});

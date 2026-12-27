import type { Locator, Page } from "@playwright/test";
import { POST, POST_WITH_IMAGES, attributeOf, box, expect, styleOf, test, textOf } from "../helpers.ts";

const copyButton = (page: Page): Locator => page.locator(".copy-button").first();
const copyStatus = (page: Page): Locator => page.locator(".copy-status");

test.describe("copy button", () => {
  test("copies the code and says so for a moment", async ({ page, context, browserName }) => {
    test.skip(browserName !== "chromium", "reading the clipboard needs Chromium");
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    await page.goto(POST);
    const code = await textOf(page.locator("pre code").first());
    await copyButton(page).click();
    await expect(copyStatus(page)).toHaveText("Copied");
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(code.trimEnd());
    await expect(copyStatus(page)).toHaveText("");
    await expect(copyButton(page)).toHaveAttribute("title", "Copy code");
  });

  test("says when copying fails", async ({ page }) => {
    await page.addInitScript(() => Object.defineProperty(navigator, "clipboard", { value: { writeText: () => Promise.reject(new Error("denied")) } }));
    await page.goto(POST);
    await copyButton(page).click();
    await expect(copyStatus(page)).toHaveText("Copy failed");
  });
});

test("only code that is too wide can be focused to scroll it, also after turning the phone @desktop", async ({ page }) => {
  const misjudged = (): Promise<number> => page.locator(".prose pre").evaluateAll((all) => all.filter((pre) => (pre.scrollWidth > pre.clientWidth) !== pre.hasAttribute("tabindex")).length);
  const focusable = page.locator(".prose pre[tabindex]");
  await page.setViewportSize({ width: 1440, height: 700 });
  await page.goto(POST);
  await expect.poll(misjudged).toBe(0);
  const onDesktop = await focusable.count();
  await page.setViewportSize({ width: 320, height: 700 });
  await expect.poll(misjudged).toBe(0);
  expect(await focusable.count()).toBeGreaterThan(onDesktop);
});

test("a heading lights up when jumped to, also the second time @desktop", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 800 });
  await page.goto(POST);
  const link = page.locator(".toc a").nth(1);
  const heading = page.locator(`[id="${(await attributeOf(link, "href")).slice(1)}"]`);
  await link.click();
  const isLit = (): Promise<boolean> => heading.evaluate((element) => element.getAnimations().length > 0);
  await expect.poll(isLit).toBe(true);
  await expect.poll(isLit).toBe(false);
  await link.click();
  await expect.poll(isLit, { intervals: [50] }).toBe(true);
});

test("external links have an icon", async ({ page }) => {
  await page.goto(POST);
  const link = page.locator('.prose a[rel~="external"]').first();
  expect(await styleOf(link, "mask-image", "::after") + await styleOf(link, "-webkit-mask-image", "::after")).toContain("svg");
  expect(Number.parseFloat(await styleOf(link, "padding-inline-end", "::after"))).toBeGreaterThan(0);
  const unmarked = await page.locator(".prose a").evaluateAll((all: HTMLAnchorElement[]) => all.filter(({ origin, relList }) => origin !== location.origin && !relList.contains("external")).length);
  expect(unmarked).toBe(0);
});

test("page title fits above its line on a phone @phone", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 700 });
  await page.goto(POST);
  const [title, header] = [await box(page.locator("h1")), await box(page.locator(".page-header"))];
  expect(title.right).toBeLessThanOrEqual(header.right);
});

test("pen strokes stay visible in high contrast mode", async ({ page }) => {
  await page.emulateMedia({ forcedColors: "active" });
  await page.goto(POST_WITH_IMAGES);
  test.skip(!(await page.evaluate(() => matchMedia("(forced-colors: active)").matches)), "this test browser has no high contrast mode");
  const bar = await styleOf(page.locator("blockquote").first(), "background-color", "::before");
  expect(bar).not.toBe(await styleOf(page.locator("body"), "background-color"));
});

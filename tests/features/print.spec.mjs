import { POST, POST_WITH_IMAGES, expect, styleOf, test } from "../helpers.mjs";

test("print leaves out the drawings @desktop", async ({ page }) => {
  await page.goto("/uses/");
  await page.emulateMedia({ media: "print" });
  for (const selector of [".title-line", ".doodle", ".sketch"]) await expect(page.locator(selector).first()).toBeHidden();
});

test("quotes keep their bar in print, where browsers leave out backgrounds @desktop", async ({ page }) => {
  await page.goto(POST_WITH_IMAGES);
  await page.emulateMedia({ media: "print" });
  await expect(page.locator("blockquote").first()).not.toHaveCSS("border-left-width", "0px");
});

test("print shows only the text, in black on white, with link addresses @desktop", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "dark" });
  await page.goto(POST);
  await page.emulateMedia({ media: "print", colorScheme: "dark" });
  for (const selector of [".site-header", ".site-footer", ".toc", ".copy-button", ".post-nav"]) {
    await expect(page.locator(selector).first()).toBeHidden();
  }
  await expect(page.locator("article")).toBeVisible();
  await expect(page.locator("body")).toHaveCSS("background-color", "rgb(255, 255, 255)");
  await expect(page.locator("body")).toHaveCSS("color", "rgb(0, 0, 0)");
  expect(await styleOf(page.locator('.prose a[href^="http"]').first(), "content", "::after")).toMatch(/http|attr\(href\)/);
});

import { POST, expect, styleOf, test } from "../helpers.mjs";

test("print shows only the text, in black on white, with link addresses", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "dark" });
  await page.goto(POST);
  await page.emulateMedia({ media: "print", colorScheme: "dark" });
  for (const selector of [".site-header", ".site-footer", ".toc", ".copy-button", ".post-nav"]) {
    await expect(page.locator(selector).first()).toBeHidden();
  }
  await expect(page.locator("article")).toBeVisible();
  await expect(page.locator("body")).toHaveCSS("background-color", "rgb(255, 255, 255)");
  await expect(page.locator("body")).toHaveCSS("color", "rgb(0, 0, 0)");
  await page.goto("/");
  expect(await styleOf(page.locator('.prose a[href^="http"]').first(), "content", "::after")).toMatch(/http|attr\(href\)/);
});

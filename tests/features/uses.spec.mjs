import { box, expect, test } from "../helpers.mjs";

test("lists computer, devices and software, each with what it is", async ({ page }) => {
  await page.goto("/uses/");
  await expect(page.locator(".uses h2")).toHaveText(["Computer", "Devices", "Software"]);
  await expect(page.locator('.uses ul[role="list"]')).toHaveCount(3);
  for (const item of await page.locator(".uses li").allTextContents()) expect(item).toMatch(/^\S.* \S/);
});

test("what something is stands on the line of its name", async ({ page }) => {
  await page.goto("/uses/");
  const phone = page.locator(".uses li", { hasText: "Google Pixel 8" });
  expect((await box(phone)).height).toBeLessThan((await box(phone.locator("strong"))).height * 1.5);
});

test("a heading lights up when jumped to", async ({ page }) => {
  await page.goto("/uses/");
  await page.locator("#software a").click();
  await expect(page).toHaveURL(/#software$/);
  await expect(page.locator("#software")).toHaveCSS("animation-name", "target-highlight");
});

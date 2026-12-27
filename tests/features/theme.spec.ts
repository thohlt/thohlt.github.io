import type { Page } from "@playwright/test";
import { POST, animationsDone, box, expect, styleOf, test } from "../helpers.ts";

const button = (page: Page) => page.locator(".theme-button");
const menu = (page: Page) => page.locator("#theme-menu");
const choice = (page: Page, theme: string) => page.locator(`[data-theme-choice="${theme}"]`);
const background = (page: Page) => styleOf(page.locator("body"), "background-color");

const LIGHT = "rgb(244, 244, 242)";
const DARK = "rgb(38, 38, 38)";

const choose = async (page: Page, theme: string) => {
  await button(page).click();
  await choice(page, theme).click();
  await expect(choice(page, theme)).toHaveAttribute("aria-pressed", "true");
};

const withoutPopover = () => {
  delete (HTMLElement.prototype as Partial<HTMLElement>).popover;
  const { supports } = CSS;
  CSS.supports = (...query: string[]) => !query.join().includes("anchor-name") && supports.apply(CSS, query as [string]);
};

const expectMenuBelowButton = async (page: Page) => {
  await animationsDone(page);
  const [buttonBox, menuBox] = [await box(button(page)), await box(menu(page))];
  expect(Math.abs(menuBox.top - buttonBox.bottom)).toBeLessThanOrEqual(1);
  expect(Math.abs(menuBox.right - buttonBox.right)).toBeLessThanOrEqual(1);
  expect(menuBox.height).toBeLessThan(buttonBox.height * 5);
};

test("menu opens right below its button, only as tall as its entries", async ({ page }) => {
  await page.goto("/");
  await button(page).click();
  await expect(menu(page)).toBeVisible();
  await expectMenuBelowButton(page);
});

test("menu is placed by JavaScript without CSS anchor positioning", async ({ page }) => {
  await page.addInitScript(() => {
    const { supports } = CSS;
    CSS.supports = (...query: string[]) => !query.join().includes("anchor-name") && supports.apply(CSS, query as [string]);
  });
  await page.goto("/");
  await button(page).click();
  await expect(menu(page)).toBeVisible();
  expect(await menu(page).evaluate(({ style }) => style.insetBlockStart)).toMatch(/px$/);
  await expectMenuBelowButton(page);
});

test("menu stays on the screen when its button is partly scrolled away @phone", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await page.goto("/");
  await button(page).evaluate((element: HTMLElement) => element.click());
  await expect(menu(page)).toBeVisible();
  const { left, right } = await box(menu(page));
  expect(left).toBeGreaterThanOrEqual(0);
  expect(right).toBeLessThanOrEqual(320);
});

test("menu works without the popover API", async ({ page }) => {
  await page.addInitScript(withoutPopover);
  await page.goto("/");
  await menu(page).evaluate((element) => element.removeAttribute("popover"));
  await page.addStyleTag({ content: ".theme-menu:not([data-open]) { display: none } .theme-menu { position: fixed }" });

  await expect(button(page)).toHaveAttribute("aria-expanded", "false");
  await button(page).click();
  await expect(button(page)).toHaveAttribute("aria-expanded", "true");
  await expect(choice(page, "system")).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(menu(page)).toBeHidden();
  await expect(button(page)).toBeFocused();

  await button(page).click();
  await page.locator("h1").click();
  await expect(menu(page)).toBeHidden();

  await choose(page, "dark");
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await expect(menu(page)).toBeHidden();
});

for (const [theme, color, scheme] of [["light", LIGHT, "dark"], ["dark", DARK, "light"]] as const) {
  test(`${theme} theme wins over the system setting and survives a reload @desktop`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: scheme });
    await page.goto("/");
    await choose(page, theme);
    await expect.poll(() => background(page)).toBe(color);
    await expect(button(page)).toBeFocused();
    await expect(button(page)).toHaveAttribute("aria-label", new RegExp(`^Theme: ${theme}$`, "i"));

    await page.reload();
    expect(await background(page)).toBe(color);
    await button(page).click();
    await expect(choice(page, theme)).toHaveAttribute("aria-pressed", "true");
    await expect(page.locator('[data-theme-choice][aria-pressed="true"]')).toHaveCount(1);
  });
}

test("system theme follows the device and stores nothing @desktop", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "light" });
  await page.goto("/");
  await choose(page, "dark");
  await choose(page, "system");
  expect(await page.evaluate(() => localStorage.length)).toBe(0);
  await expect.poll(() => background(page)).toBe(LIGHT);
  await page.emulateMedia({ colorScheme: "dark" });
  await expect.poll(() => background(page)).toBe(DARK);
});

test("saved theme applies before the page is shown @desktop", async ({ page }) => {
  await page.route("**/*.mjs*", (route) => route.abort());
  await page.goto("/");
  await page.evaluate(() => localStorage.setItem("theme", "dark"));
  await page.reload();
  expect(await background(page)).toBe(DARK);
});

test("browser bar color follows the chosen theme @desktop", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "light" });
  await page.goto("/");
  await choose(page, "dark");
  const active = () => page.locator('meta[name="theme-color"]').evaluateAll((metas: HTMLMetaElement[]) => metas.filter(({ media }) => matchMedia(media).matches).map(({ content }) => content));
  await expect.poll(active).toEqual(["#262626"]);
});

test("keyboard moves through the menu and Escape closes it", async ({ page }) => {
  await page.goto("/");
  await button(page).click();
  await expect(choice(page, "system")).toBeFocused();
  await page.keyboard.press("ArrowDown");
  await expect(choice(page, "light")).toBeFocused();
  await page.keyboard.press("ArrowUp");
  await page.keyboard.press("ArrowUp");
  await expect(choice(page, "dark")).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(menu(page)).toBeHidden();
  await expect(button(page)).toBeFocused();
});

test("other open tabs follow the choice @desktop", async ({ page, context }) => {
  await page.goto("/");
  const otherTab = await context.newPage();
  await otherTab.goto("/blog/");
  await choose(otherTab, "dark");
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
});

test("code blocks follow the chosen theme @desktop", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "light" });
  await page.goto(POST);
  const code = page.locator("article pre").first();
  const light = await styleOf(code, "background-color");
  await choose(page, "dark");
  await expect.poll(() => styleOf(code, "background-color")).not.toBe(light);
  expect(await styleOf(code, "color-scheme")).toBe("dark");
});

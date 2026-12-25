import { POST, box, expect, styleOf, test } from "../helpers.mjs";

const SMALL_PHONE = { width: 320, height: 640 };
const PHONE = { width: 390, height: 800 };
const DESKTOP = { width: 1280, height: 800 };

test("links lead to the sections of the site", async ({ page }) => {
  await page.goto("/");
  const links = await page.locator(".site-header a").evaluateAll((all) => all.map(({ pathname }) => pathname));
  expect(links).toEqual(["/", "/blog/", "/photography/", "/uses/", "/favorites/", "/search/", "/rss.xml"]);
});

for (const [path, label, current] of [["/", "Home", "page"], ["/blog/", "Blog", "page"], [POST, "Blog", "true"], ["/photography/", "Photography", "page"], ["/uses/", "Uses", "page"], ["/favorites/", "Favorites", "page"], ["/search/", "Search", "page"]]) {
  test(`marks ${label} as current on ${path}`, async ({ page }) => {
    await page.goto(path);
    const link = page.locator(".site-header [aria-current]");
    await expect(link).toHaveCount(1);
    await expect(link).toHaveAttribute("aria-current", current);
    await expect(link).toHaveAttribute("title", new RegExp(`^${label}`));
  });
}

for (const [name, viewport, hasLabel] of [["only icons on phones", PHONE, false], ["icons in front of labels on larger screens", DESKTOP, true]]) {
  test(`shows ${name}, always with a name`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await page.goto("/");
    const link = page.locator(".menu-item").first();
    await expect(link).toHaveText("Blog");
    const [icon, label] = [await box(link.locator(".icon")), await box(link.locator(".menu-label"))];
    expect(icon.width).toBeGreaterThanOrEqual(24);
    expect(label.width > 1).toBe(hasLabel);
    expect(label.left >= icon.right).toBe(hasLabel);
  });
}

for (const width of [360, 390, 768, 1280]) {
  test(`fits on one line without scrolling at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await page.goto("/");
    const menu = page.locator(".menu");
    expect(await menu.evaluate(({ scrollWidth, clientWidth }) => scrollWidth - clientWidth)).toBeLessThanOrEqual(0);
    expect((await box(menu)).height).toBeLessThan(60);
  });
}

test("on very small screens the icons scroll and the logo stays", async ({ page }) => {
  await page.setViewportSize(SMALL_PHONE);
  await page.goto("/");
  const [logo, button] = [page.locator(".home"), page.locator(".theme-button")];
  const logoBefore = await box(logo);
  expect((await box(button)).right).toBeGreaterThan(SMALL_PHONE.width);
  await button.focus();
  await expect.poll(async () => (await box(button)).right).toBeLessThanOrEqual(SMALL_PHONE.width);
  expect(await box(logo)).toEqual(logoBefore);
});

test("stays at the top while scrolling", async ({ page }) => {
  await page.goto(POST);
  await page.evaluate(() => scrollTo(0, 1000));
  await expect.poll(async () => (await box(page.locator(".site-header"))).top).toBe(0);
});

test("skip link appears on focus and leads to the content", async ({ page }) => {
  await page.goto("/");
  const link = page.locator(".skip-link");
  expect((await box(link)).bottom).toBeLessThan(0);
  await link.focus();
  expect((await box(link)).top).toBeGreaterThanOrEqual(0);
  await expect(link).toHaveAttribute("href", "#main");
  await expect(page.locator("main#main")).toHaveCount(1);
});

test("keyboard focus is visible", async ({ page, browserName }) => {
  test.skip(browserName === "webkit", "Safari skips links with Tab by default");
  await page.goto("/");
  await page.keyboard.press("Tab");
  await page.keyboard.press("Tab");
  const focused = page.locator(".home");
  await expect(focused).toBeFocused();
  expect(await styleOf(focused, "outline-style")).toBe("solid");
  expect(await styleOf(focused, "outline-width")).toBe("2px");
});

test("footer has the year, the legal pages and the contact links", async ({ page }) => {
  await page.goto("/");
  const footer = page.locator(".site-footer");
  await expect(footer).toContainText(`© ${new Date().getFullYear()} Thilo Hohlt`);
  const links = await footer.locator("a").evaluateAll((all) => all.map(({ href }) => href));
  expect(links).toEqual([
    expect.stringContaining("/legal-disclosure/"),
    expect.stringContaining("/privacy-policy/"),
    "https://github.com/thohlt/thohlt.github.io",
    expect.stringContaining("https://pagespeed.web.dev/analysis?url="),
    "mailto:contact@thilohohlt.com",
    "https://github.com/thohlt",
  ]);
});

import { POST, box, expect, styleOf, test } from "../helpers.mjs";

const PHONE = { width: 390, height: 800 };
const DESKTOP = { width: 1280, height: 800 };

test("links lead to the sections of the site", async ({ page }) => {
  await page.goto("/");
  const links = await page.locator(".site-header a").evaluateAll((all) => all.map(({ pathname }) => pathname));
  expect(links).toEqual(["/", "/blog/", "/photography/", "/search/", "/rss.xml"]);
});

for (const [path, label, current] of [["/", "Home", "page"], ["/blog/", "Blog", "page"], [POST, "Blog", "true"], ["/photography/", "Photography", "page"], ["/search/", "Search", "page"]]) {
  test(`marks ${label} as current on ${path}`, async ({ page }) => {
    await page.goto(path);
    const link = page.locator(".site-header [aria-current]");
    await expect(link).toHaveCount(1);
    await expect(link).toHaveAttribute("aria-current", current);
    await expect(link).toHaveAttribute("title", new RegExp(`^${label}`));
  });
}

for (const [name, viewport, hasIcon] of [["icons on phones", PHONE, true], ["labels on larger screens", DESKTOP, false]]) {
  test(`shows ${name}, always with a name`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await page.goto("/");
    const link = page.locator(".menu-item").first();
    await expect(link).toHaveText("Blog");
    await expect(link.locator(".icon")).toHaveCSS("display", hasIcon ? "block" : "none");
    expect((await box(link.locator(".menu-label"))).width > 1).toBe(!hasIcon);
  });
}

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

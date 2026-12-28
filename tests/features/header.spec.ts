import { POST, asApp, box, deviceFor, expect, styleOf, test } from "../helpers.ts";

const SMALL_PHONE = { width: 320, height: 640 };
const PHONE = { width: 390, height: 800 };
const DESKTOP = { width: 1280, height: 800 };

for (const [name, viewport, hasLabel] of [["only icons on phones", PHONE, false], ["only labels on larger screens", DESKTOP, true]] as const) {
  test(`shows ${name}, always with a name ${deviceFor(viewport)}`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await page.goto("/");
    const link = page.locator(".menu-item:visible").first();
    await expect(link).toHaveText("Blog");
    expect((await box(link.locator(".icon"))).width > 0).toBe(!hasLabel);
    expect((await box(link.locator(".menu-label"))).width > 1).toBe(hasLabel);
  });
}

for (const width of [360, 390, 768, 1280]) {
  test(`fits on one line without scrolling at ${width}px ${deviceFor({ width })}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await page.goto("/");
    const menu = page.locator(".menu");
    expect(await menu.evaluate(({ scrollWidth, clientWidth }) => scrollWidth - clientWidth)).toBeLessThanOrEqual(0);
    expect((await box(menu)).height).toBeLessThan(60);
  });
}

test("on very small screens the icons scroll and the logo stays @phone", async ({ page }) => {
  await page.setViewportSize(SMALL_PHONE);
  await page.goto("/");
  const [logo, button] = [page.locator(".home"), page.locator(".theme-button")];
  const logoBefore = await box(logo);
  expect((await box(button)).right).toBeGreaterThan(SMALL_PHONE.width);
  await button.focus();
  await expect.poll(async () => (await box(button)).right).toBeLessThanOrEqual(SMALL_PHONE.width);
  expect(await box(logo)).toEqual(logoBefore);
});

test("on touch screens, the entry that was tapped last is not highlighted after a return to the page @phone", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  test.skip(await page.evaluate(() => matchMedia("(hover: hover)").matches), "this browser has a mouse, and the phones of the other engines run it");
  const blog = page.locator('.menu-item[href="/blog/"]');
  const lookBefore = await styleOf(blog, "background-color");
  // Phones leave :hover on it.
  await blog.hover();
  expect(await blog.evaluate((item) => item.matches(":hover"))).toBe(true);
  await expect(blog).toHaveCSS("background-color", lookBefore);
});

for (const isApp of [false, true]) {
  test(`icons keep their size while they are pressed ${isApp ? "in the app" : "on the website"} @phone`, async ({ page }) => {
    if (isApp) await page.addInitScript(asApp);
    await page.setViewportSize(PHONE);
    await page.goto("/");
    for (const selector of ['.menu-item[href="/blog/"]', '.menu a[href="/search/"]', ".theme-button"]) {
      const icon = page.locator(`${selector} .icon:visible`);
      await icon.hover();
      await page.mouse.down();
      const sizes = await icon.evaluate(async (element) => {
        const measured: number[] = [];
        const start = performance.now();
        while (performance.now() - start < 300) {
          await new Promise<void>((resolve) => { requestAnimationFrame(() => { resolve(); }); });
          const { a, b } = new DOMMatrix(getComputedStyle(element).transform);
          measured.push(Math.hypot(a, b));
        }
        return measured;
      });
      for (const size of sizes) expect(size).toBeCloseTo(1, 2);
      // Released elsewhere, so no page opens.
      await page.mouse.move(195, 400);
      await page.mouse.up();
    }
  });
}

test("stays at the top while scrolling", async ({ page }) => {
  await page.goto(POST);
  await page.evaluate(() => { scrollTo(0, 1000); });
  await expect.poll(async () => (await box(page.locator(".site-header"))).top).toBe(0);
});

test("skip link appears on focus and leads to the content", async ({ page }) => {
  await page.goto("/");
  const link = page.locator(".skip-link");
  expect((await box(link)).bottom).toBeLessThan(0);
  await link.focus();
  await expect.poll(async () => (await box(link)).top).toBeGreaterThanOrEqual(0);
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

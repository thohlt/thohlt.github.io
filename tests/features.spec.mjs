import { expect, test } from "@playwright/test";

const POST = "/blog/nixos-with-ext4-and-luks/";

const box = (locator) => locator.evaluate((element) => {
  const { top, right, bottom, left, height } = element.getBoundingClientRect();
  return { top, right, bottom, left, height };
});

const scrollToEnd = (page) => page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight));

const openContents = async (page) => {
  const details = page.locator(".toc details");
  if (!(await details.evaluate(({ open }) => open))) await page.locator(".toc summary").click();
  await expect(details).toHaveAttribute("open");
};

test.describe("theme menu", () => {
  test("opens right below its button, only as tall as its entries", async ({ page }) => {
    await page.goto("/");
    const button = page.locator(".theme-button");
    const menu = page.locator("#theme-menu");
    await button.click();
    await expect(menu).toBeVisible();

    const [buttonBox, menuBox] = [await box(button), await box(menu)];
    expect(Math.abs(menuBox.top - buttonBox.bottom)).toBeLessThanOrEqual(1);
    expect(Math.abs(menuBox.right - buttonBox.right)).toBeLessThanOrEqual(1);
    expect(menuBox.height).toBeLessThan(buttonBox.height * 5);
  });

  test("keeps the chosen theme after a reload", async ({ page }) => {
    await page.goto("/");
    await page.locator(".theme-button").click();
    await page.getByRole("button", { name: "Dark", exact: true }).click();
    await page.reload();
    await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
    expect(await page.evaluate(() => getComputedStyle(document.documentElement).colorScheme)).toBe("dark");
  });
});

test.describe("table of contents", () => {
  test("bar leaves no gap below the site header while scrolling", async ({ page }) => {
    for (const width of [390, 744, 820, 1100]) {
      await page.setViewportSize({ width, height: 800 });
      await page.goto(POST);
      await page.evaluate(() => scrollTo(0, 1500));
      const toc = page.locator(".toc");
      // The bar's background reaches this far up under the header.
      const overlap = await toc.evaluate((element) => parseFloat(getComputedStyle(element).borderImageOutset));
      const gap = (await box(toc)).top - overlap - (await box(page.locator(".site-header"))).bottom;
      expect(gap, `gap at ${width}px`).toBeLessThanOrEqual(0);
    }
  });

  for (const [name, viewport] of Object.entries({ portrait: { width: 390, height: 700 }, landscape: { width: 844, height: 390 }, desktop: { width: 1440, height: 600 } })) {
    test(`list ends on the screen (${name})`, async ({ page }) => {
      await page.setViewportSize(viewport);
      await page.goto(POST);
      await openContents(page);
      const scroller = page.locator(viewport.width >= 1124 ? ".toc" : ".toc details > ul");
      await expect.poll(async () => (await box(scroller)).bottom).toBeLessThanOrEqual(viewport.height);
    });

    test(`marks the picked entry and the last section at the end (${name})`, async ({ page }) => {
      await page.setViewportSize(viewport);
      await page.goto(POST);
      const links = page.locator(".toc a");
      const count = await links.count();
      for (let index = 0; index < count; index++) {
        await openContents(page);
        await links.nth(index).click();
        await expect(links.nth(index)).toHaveAttribute("aria-current", "location");
      }
      await page.goto(POST);
      await scrollToEnd(page);
      await expect(links.last()).toHaveAttribute("aria-current", "location");
    });
  }
});

test.describe("photo viewer", () => {
  test("opens, pages with the arrow keys, closes and returns the focus", async ({ page }) => {
    await page.goto("/photography/");
    const photos = page.locator(".gallery a");
    const dialog = page.locator("#lightbox");
    await photos.first().click();
    await expect(dialog).toBeVisible();
    await page.keyboard.press("ArrowRight");
    await expect(page.locator(".lightbox-position")).toHaveText(/^2 of /);
    await expect(page).toHaveURL(new RegExp(`#${await photos.nth(1).getAttribute("id")}$`));
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
    await expect(photos.nth(1)).toBeFocused();
  });

  test("opens a linked photo", async ({ page }) => {
    await page.goto("/photography/");
    const id = await page.locator(".gallery a").nth(3).getAttribute("id");
    await page.goto(`/photography/?linked#${id}`);
    await expect(page.locator("#lightbox")).toBeVisible();
    await expect(page.locator(".lightbox-position")).toHaveText(/^4 of /);
  });

  test("closes on the first tap after a swipe", async ({ page, browserName, hasTouch }) => {
    test.skip(browserName !== "chromium" || !hasTouch, "real touch events need Chromium");
    await page.goto("/photography/");
    await page.locator(".gallery a").first().tap();
    await expect(page.locator("#lightbox")).toBeVisible();

    // Paced like a finger: Chrome treats faster or slower input differently.
    await page.waitForTimeout(300);
    const client = await page.context().newCDPSession(page);
    const touch = (type, x, y) => client.send("Input.dispatchTouchEvent", { type, touchPoints: type === "touchEnd" ? [] : [{ x, y }] });
    await touch("touchStart", 320, 420);
    for (let x = 300; x >= 80; x -= 20) {
      await touch("touchMove", x, 420);
      await page.waitForTimeout(16);
    }
    await touch("touchEnd");
    await expect(page.locator(".lightbox-position")).toHaveText(/^2 of /);

    await page.waitForTimeout(100);
    const photo = await box(page.locator("#lightbox figure img"));
    await touch("touchStart", 200, photo.top / 2);
    await touch("touchEnd");
    await expect(page.locator("#lightbox")).toBeHidden();
  });
});

test("photo filter shows only the chosen country and keeps it in the URL", async ({ page }) => {
  await page.goto("/photography/");
  const country = page.getByLabel("Country");
  const value = await country.locator("option").nth(1).getAttribute("value");
  await country.selectOption(value);
  await expect(page).toHaveURL(new RegExp(`country=${encodeURIComponent(value).replaceAll("%20", "\\+")}`));
  const countries = await page.locator(".gallery > li:visible").evaluateAll((items) => [...new Set(items.map(({ dataset }) => dataset.country))]);
  expect(countries).toEqual([value]);
});

test("search finds a post despite a typo", async ({ page }) => {
  await page.goto("/search/");
  await page.locator("#search-input").fill("privcy");
  await expect(page.locator(".search-results a").filter({ hasText: /privacy/i }).first()).toBeVisible();
});

test("copy button copies the code", async ({ page, context, browserName }) => {
  test.skip(browserName !== "chromium", "reading the clipboard needs Chromium");
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.goto(POST);
  const code = await page.locator("pre code").first().textContent();
  await page.getByRole("button", { name: /copy/i }).first().click();
  await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toBe(code.trimEnd());
});

test.describe("without JavaScript", () => {
  test.use({ javaScriptEnabled: false });

  test("content and links work, and script-only controls are hidden", async ({ page }) => {
    await page.goto(POST);
    await expect(page.locator(".theme-button")).toBeHidden();
    await expect(page.locator(".toc a").first()).toBeVisible();
    await expect(page.locator("article")).toBeVisible();

    await page.goto("/photography/");
    await expect(page.locator(".gallery-filter")).toBeHidden();
    await expect(page.locator(".gallery-note")).toBeVisible();
    await expect(page.locator(".gallery a").first()).toHaveAttribute("href", /\.(WEBP|webp)$/);

    await page.goto("/search/");
    await expect(page.locator('input[type="submit"]')).toBeVisible();
  });
});

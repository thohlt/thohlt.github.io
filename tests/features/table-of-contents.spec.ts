import type { Locator, Page } from "@playwright/test";
import { POST, animationsDone, attributeOf, box, deviceFor, expect, hiddenFocusFrame, scrollToEnd, test, textOf } from "../helpers.ts";

const SCREENS = {
  portrait: { width: 390, height: 700 },
  landscape: { width: 844, height: 390 },
  desktop: { width: 1440, height: 600 },
};
const SIDEBAR_MIN_WIDTH = 1124;

const summary = (page: Page): Locator => page.locator(".toc summary");
const links = (page: Page): Locator => page.locator(".toc a");
const openDetails = (page: Page): Locator => page.locator(".toc details[open]");

const openContents = async (page: Page): Promise<void> => {
  if (await openDetails(page).count() === 0) await summary(page).click();
  await expect(openDetails(page)).toHaveCount(1);
};

const headingFor = async (page: Page, link: Locator): Promise<Locator> => page.locator(`[id="${decodeURIComponent((await attributeOf(link, "href")).slice(1))}"]`);

for (const width of [390, 744, 820, 1100]) {
  test(`bar leaves no gap below the site header while scrolling (${width}px) ${deviceFor({ width })}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await page.goto(POST);
    await page.evaluate(() => { scrollTo(0, 1500); });
    const toc = page.locator(".toc");
    // The bar's background reaches this far up under the header.
    const overlap = await toc.evaluate((element) => Number.parseFloat(getComputedStyle(element).borderImageOutset));
    const gap = (await box(toc)).top - overlap - (await box(page.locator(".site-header"))).bottom;
    expect(gap).toBeLessThanOrEqual(0);
  });
}

for (const [name, viewport] of Object.entries(SCREENS)) {
  test(`list ends on the screen (${name}) ${deviceFor(viewport)}`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await page.goto(POST);
    await openContents(page);
    const scroller = page.locator(viewport.width >= SIDEBAR_MIN_WIDTH ? ".toc" : ".toc details > ul");
    await expect.poll(async () => (await box(scroller)).bottom).toBeLessThanOrEqual(viewport.height);
  });

  test(`shows the whole focus frame of the title and the entries (${name}) ${deviceFor(viewport)}`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await page.goto(POST);
    if (await openDetails(page).count() === 0) await summary(page).press("Enter");
    await expect(openDetails(page)).toHaveCount(1);
    await animationsDone(page);
    expect(await hiddenFocusFrame(summary(page))).toBe(0);
    expect(await hiddenFocusFrame(links(page).first())).toBe(0);
  });

  test(`every entry leads to its section and is marked (${name}) ${deviceFor(viewport)}`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await page.goto(POST);
    const count = await links(page).count();
    for (let index = 0; index < count; index++) {
      await openContents(page);
      const link = links(page).nth(index);
      await link.click();
      await expect(link).toHaveAttribute("aria-current", "location");
      await expect(page.locator(".toc [aria-current]")).toHaveCount(1);

      const heading = await box(await headingFor(page, link));
      const covered = viewport.width >= SIDEBAR_MIN_WIDTH ? page.locator(".site-header") : page.locator(".toc");
      expect(heading.top).toBeGreaterThanOrEqual((await box(covered)).bottom);
      expect(heading.bottom).toBeLessThanOrEqual(viewport.height);
    }
  });

  test(`last section is current at the end of the page (${name}) ${deviceFor(viewport)}`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await page.goto(POST);
    await scrollToEnd(page);
    await expect(links(page).last()).toHaveAttribute("aria-current", "location");
  });
}

test("bar shows the section being read @phone", async ({ page }) => {
  await page.setViewportSize(SCREENS.portrait);
  await page.goto(POST);
  const heading = await headingFor(page, links(page).nth(2));
  await heading.evaluate((element) => { scrollBy(0, element.getBoundingClientRect().top - 120); });
  await expect(page.locator(".toc-current")).toHaveText(await textOf(links(page).nth(2)));
});

test("list is closed at first on phones and closes on pick, outside click and Escape @phone", async ({ page }) => {
  await page.setViewportSize(SCREENS.portrait);
  await page.goto(POST);
  await expect(openDetails(page)).toHaveCount(0);

  await openContents(page);
  await links(page).nth(1).click();
  await expect(openDetails(page)).toHaveCount(0);

  await openContents(page);
  await page.mouse.click(195, 690);
  await expect(openDetails(page)).toHaveCount(0);

  await openContents(page);
  await page.keyboard.press("Escape");
  await expect(openDetails(page)).toHaveCount(0);
  await expect(summary(page)).toBeFocused();
});

test("arrow keys move through the list from the current entry @phone", async ({ page }) => {
  await page.setViewportSize(SCREENS.portrait);
  await page.goto(POST);
  await openContents(page);
  await expect(links(page).first()).toBeFocused();
  await page.keyboard.press("ArrowDown");
  await expect(links(page).nth(1)).toBeFocused();
  await page.keyboard.press("ArrowUp");
  await page.keyboard.press("ArrowUp");
  await expect(links(page).last()).toBeFocused();
});

test("sidebar is open at first, beside the text, and can be collapsed @desktop", async ({ page }) => {
  await page.setViewportSize(SCREENS.desktop);
  await page.goto(POST);
  await expect(openDetails(page)).toHaveCount(1);
  expect((await box(page.locator(".toc"))).left).toBeGreaterThan((await box(page.locator("article"))).right);
  await summary(page).click();
  await expect(links(page).first()).toBeHidden();
});

test("sidebar keeps the current entry in view on short screens @desktop", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 260 });
  await page.goto(POST);
  await scrollToEnd(page);
  await expect(links(page).last()).toHaveAttribute("aria-current", "location");
  const [toc, last] = [await box(page.locator(".toc")), await box(links(page).last())];
  expect(last.bottom).toBeLessThanOrEqual(toc.bottom + 1);
});

test("layout switches when the window is resized @desktop", async ({ page }) => {
  const isOpen = (): Promise<boolean> => page.locator(".toc details").evaluate(({ open }: HTMLDetailsElement) => open);
  await page.setViewportSize(SCREENS.desktop);
  await page.goto(POST, { waitUntil: "networkidle" });
  await page.setViewportSize(SCREENS.portrait);
  await expect.poll(isOpen).toBe(false);
  await page.setViewportSize(SCREENS.desktop);
  await expect.poll(isOpen).toBe(true);
});

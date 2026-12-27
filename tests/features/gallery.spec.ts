import type { Page } from "@playwright/test";
import { type Box, animationsDone, box, deviceFor, expect, styleOf, test } from "../helpers.ts";

const GALLERY = "/photography/";

const items = (page: Page) => page.locator(".gallery > li");
const visibleItems = (page: Page) => page.locator(".gallery > li:not([hidden])");
const filterButton = (page: Page, name: string) => page.locator(`[data-filter="${name}"] .filter-button`);
const menu = (page: Page) => page.locator("#country-menu");
const choices = (page: Page) => page.locator("#country-menu button");
const pressed = (page: Page) => page.locator('#country-menu [aria-pressed="true"]');

const pick = async (page: Page, index: number) => {
  await filterButton(page, "country").click();
  await expect(menu(page)).toBeVisible();
  // Playwright scrolls the page when it has to retry a click on something that still moves.
  await animationsDone(page);
  await choices(page).nth(index).click();
  await expect(menu(page)).toBeHidden();
};
const count = (page: Page) => page.locator(".gallery-count");

test("shows every photo once, with a description and reserved space", async ({ page }) => {
  await page.goto(GALLERY);
  const images = await page.locator(".gallery img").evaluateAll((all: HTMLImageElement[]) => all.map((image) => ({
    alt: image.alt, width: image.getAttribute("width"), height: image.getAttribute("height"), lazy: image.getAttribute("loading") === "lazy",
  })));
  for (const { alt, width, height } of images) {
    expect(alt).toMatch(/, \d{4}$/);
    expect(Number(width) * Number(height)).toBeGreaterThan(0);
  }
  expect(images.findIndex(({ lazy }) => lazy)).toBe(3);
  const ids = await page.locator(".gallery a").evaluateAll((all) => all.map(({ id }) => id));
  expect(new Set(ids).size).toBe(ids.length);
  await expect(count(page)).toHaveText(`${ids.length} photos`);
});

test("photos come as AVIF, or as WebP where the browser does not know it", async ({ page }) => {
  await page.goto(GALLERY);
  const photo = page.locator(".gallery img").first();
  await expect.poll(() => photo.evaluate(({ complete, naturalWidth }: HTMLImageElement) => complete && naturalWidth)).toBeGreaterThan(0);
  const knowsAvif = await page.locator(".gallery source").first().evaluate(async (source: HTMLSourceElement) => {
    const image = new Image();
    image.src = source.srcset.split(" ")[0]!;
    return image.decode().then(() => true, () => false);
  });
  expect(await photo.evaluate(({ currentSrc }: HTMLImageElement) => currentSrc)).toMatch(knowsAvif ? /\.avif$/ : /\.webp$/);
});

test("country filter shows only that country and keeps it in the address", async ({ page }) => {
  await page.goto(GALLERY);
  const total = await items(page).count();
  const country = await choices(page).nth(1).getAttribute("value");
  await pick(page, 1);
  await expect(filterButton(page, "country")).toHaveText(country!);
  await expect(filterButton(page, "country")).toBeFocused();

  const countries = await visibleItems(page).evaluateAll((all) => [...new Set(all.map(({ dataset }) => dataset.country))]);
  expect(countries).toEqual([country]);
  await expect(count(page)).toHaveText(`${await visibleItems(page).count()} of ${total} photos`);
  expect(new URL(page.url()).searchParams.get("country")).toBe(country);

  await page.reload();
  await expect(filterButton(page, "country")).toHaveText(country!);
  await expect(pressed(page)).toHaveText(country!);
  await expect(pressed(page)).toHaveCount(1);
  await pick(page, 0);
  await expect(visibleItems(page)).toHaveCount(total);
  expect(new URL(page.url()).search).toBe("");
});

for (const width of [390, 820, 1440]) {
  test(`filters are as wide as the title above them (${width}px) ${deviceFor({ width })}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await page.goto(GALLERY);
    const [form, title] = await Promise.all([page.locator(".gallery-filter"), page.locator(".page-header")].map(box)) as [Box, Box];
    expect(Math.abs(form.left - title.left)).toBeLessThan(1);
    expect(Math.abs(form.right - title.right)).toBeLessThan(1);
  });
}

test("viewer pages through the filtered photos only", async ({ page }) => {
  await page.goto(GALLERY);
  await pick(page, 1);
  const visible = await visibleItems(page).count();
  await visibleItems(page).first().locator("a").click();
  await expect(page.locator(".lightbox-position")).toHaveText(`1 of ${visible}`);
});

test("unknown filter values in the address are ignored", async ({ page }) => {
  await page.goto(`${GALLERY}?country=Atlantis`);
  await expect(filterButton(page, "country")).toHaveText("All countries");
  await expect(visibleItems(page)).toHaveCount(await items(page).count());
});

test("keyboard opens the filter, moves through the countries and closes it with Escape", async ({ page }) => {
  await page.goto(GALLERY);
  await filterButton(page, "country").focus();
  await page.keyboard.press("Enter");
  await expect(choices(page).first()).toBeFocused();
  await page.keyboard.press("ArrowDown");
  await expect(choices(page).nth(1)).toBeFocused();
  await page.keyboard.press("ArrowUp");
  await page.keyboard.press("ArrowUp");
  await expect(choices(page).last()).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(menu(page)).toBeHidden();
  await expect(filterButton(page, "country")).toBeFocused();
  await expect(visibleItems(page)).toHaveCount(await items(page).count());
});

const holdBack = async (page: Page, module: RegExp) => {
  let release!: () => void;
  const released = new Promise<void>((resolve) => { release = resolve; });
  await page.route(module, async (route) => {
    await released;
    await route.continue();
  });
  return release;
};

test("country picked before the script has loaded is kept", async ({ page }) => {
  const release = await holdBack(page, /gallery-filter/);
  await page.goto(GALLERY, { waitUntil: "commit" });
  const country = await choices(page).nth(1).getAttribute("value");
  // Not every supported browser can open the menu without the script.
  await choices(page).nth(1).evaluate((choice: HTMLElement) => choice.click());
  await page.waitForURL(`**${GALLERY}?country=${country}`, { waitUntil: "commit" });
  release();
  await expect(filterButton(page, "country")).toHaveText(country!);
  await expect(count(page)).toHaveText(/^\d+ of \d+ photos$/);
});

test("filter opened before the script has loaded works like one opened later", async ({ page }) => {
  const release = await holdBack(page, /gallery-filter/);
  await page.goto(GALLERY, { waitUntil: "commit" });
  test.skip(!await page.evaluate(() => "popover" in HTMLElement.prototype), "needs the script to open");
  // Safari draws nothing before the script has loaded, so a real click would wait for it.
  await filterButton(page, "country").evaluate((button: HTMLElement) => button.click());
  await expect(menu(page)).toBeVisible();
  release();
  await expect(filterButton(page, "country")).toHaveAttribute("data-active", "");
  await expect(pressed(page)).toBeFocused();
});

const withoutAnchors = () => {
  const { supports } = CSS;
  CSS.supports = (...query: string[]) => !query.join().includes("anchor-name") && supports.apply(CSS, query as [string]);
};

for (const [name, prepare] of [["with CSS anchor positioning", () => {}], ["placed by JavaScript", withoutAnchors]] as const) {
  test(`filter opens right below its button and stays there while the page scrolls (${name}) @phone`, async ({ page }) => {
    await page.addInitScript(prepare);
    await page.setViewportSize({ width: 390, height: 600 });
    await page.goto(GALLERY);
    await page.evaluate(() => scrollTo(0, 40));
    await filterButton(page, "country").click();
    await expect(menu(page)).toBeVisible();
    await animationsDone(page);
    const expectBelowButton = async () => {
      const [button, panel] = [await box(filterButton(page, "country")), await box(menu(page))];
      expect(Math.abs(panel.top - button.bottom)).toBeLessThanOrEqual(1);
      expect(Math.abs(panel.left - button.left)).toBeLessThanOrEqual(1);
      expect(panel.right).toBeLessThanOrEqual(390);
    };
    await expectBelowButton();
    await page.evaluate(() => scrollTo(0, 0));
    await page.evaluate(() => new Promise((resolve) => { requestAnimationFrame(() => requestAnimationFrame(resolve)); }));
    await expectBelowButton();
  });

  test(`filter fades out where it was, even if the content contains its layout (${name})`, async ({ page }) => {
    await page.addInitScript(prepare);
    await page.goto(GALLERY);
    // Older browsers do this for container queries.
    await page.addStyleTag({ content: ".content { contain: layout; } .popover-menu[data-closing] { animation-play-state: paused !important; }" });
    await filterButton(page, "country").click();
    await expect(menu(page)).toBeVisible();
    await animationsDone(page);
    const open = await box(menu(page));
    await page.keyboard.press("Escape");
    const closing = await menu(page).evaluate((element) => {
      element.toggleAttribute("data-closing", true);
      element.toggleAttribute("data-open", true);
      return element.getBoundingClientRect().toJSON() as Box;
    });
    expect(Math.abs(closing.left - open.left)).toBeLessThanOrEqual(1);
    expect(Math.abs(closing.top - open.top)).toBeLessThanOrEqual(1);
    expect(Math.abs(closing.width - open.width)).toBeLessThanOrEqual(1);
  });
}

test("photo under the pointer is dimmed at once and shows the expand icon", async ({ page }) => {
  await page.goto(GALLERY);
  const photo = page.locator(".gallery a").first();
  expect(await styleOf(photo, "opacity", "::before")).toBe("0");
  await photo.hover();
  expect(await styleOf(photo, "opacity", "::before")).toBe("1");
  expect(await styleOf(photo.locator("img"), "filter")).toBe("brightness(0.7)");
  expect(await styleOf(photo.locator("img"), "transition-duration")).toBe("0s");
});

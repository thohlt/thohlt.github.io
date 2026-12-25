import { expect, styleOf, test } from "../helpers.mjs";

const GALLERY = "/photography/";

const items = (page) => page.locator(".gallery > li");
const visibleItems = (page) => page.locator(".gallery > li:not([hidden])");
const filterBy = (page, name) => page.locator(`select[name="${name}"]`);
const count = (page) => page.locator(".gallery-count");

test("shows every photo once, with a description and reserved space", async ({ page }) => {
  await page.goto(GALLERY);
  const images = await page.locator(".gallery img").evaluateAll((all) => all.map((image) => ({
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

test("country filter shows only that country and keeps it in the address", async ({ page }) => {
  await page.goto(GALLERY);
  const total = await items(page).count();
  const country = await filterBy(page, "country").locator("option").nth(1).getAttribute("value");
  await filterBy(page, "country").selectOption(country);

  const countries = await visibleItems(page).evaluateAll((all) => [...new Set(all.map(({ dataset }) => dataset.country))]);
  expect(countries).toEqual([country]);
  await expect(count(page)).toHaveText(`Showing ${await visibleItems(page).count()} of ${total} photos`);
  expect(new URL(page.url()).searchParams.get("country")).toBe(country);

  await page.reload();
  await expect(filterBy(page, "country")).toHaveValue(country);
  await filterBy(page, "country").selectOption("");
  await expect(visibleItems(page)).toHaveCount(total);
  expect(new URL(page.url()).search).toBe("");
});

test("viewer pages through the filtered photos only", async ({ page }) => {
  await page.goto(GALLERY);
  await filterBy(page, "country").selectOption({ index: 1 });
  const visible = await visibleItems(page).count();
  await visibleItems(page).first().locator("a").click();
  await expect(page.locator(".lightbox-position")).toHaveText(`1 of ${visible}`);
});

test("unknown filter values in the address are ignored", async ({ page }) => {
  await page.goto(`${GALLERY}?country=Atlantis`);
  await expect(filterBy(page, "country")).toHaveValue("");
  await expect(visibleItems(page)).toHaveCount(await items(page).count());
});

test("year filter is offered only when there is more than one year", async ({ page }) => {
  await page.goto(GALLERY);
  const years = await items(page).evaluateAll((all) => [...new Set(all.map(({ dataset }) => dataset.year))]);
  await expect(filterBy(page, "year")).toHaveCount(years.length > 1 ? 1 : 0);
});

test("photo under the pointer is dimmed at once and shows the expand icon", async ({ page }) => {
  await page.goto(GALLERY);
  const photo = page.locator(".gallery a").first();
  expect(await styleOf(photo, "opacity", "::before")).toBe("0");
  await photo.hover();
  expect(await styleOf(photo, "opacity", "::before")).toBe("1");
  expect(await styleOf(photo.locator("img"), "filter")).toBe("brightness(0.7)");
  expect(await styleOf(photo.locator("img"), "transition-duration")).toBe("0s");
});

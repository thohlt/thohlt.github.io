import { randomBytes } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
import { indexName, photoSecret, seal, sealIndex } from "../../private-photos/seal.mjs";
import { animationsDone, box, expect, hiddenFocusFrame, test } from "../helpers.mjs";
import { PUBLIC } from "../site.mjs";

const GALLERY = "/photography/";
const FOLDER = "/photography/private/";

const personKey = randomBytes(16);
const KEY = personKey.toString("base64url");
const LINK = `${GALLERY}#key=${KEY}`;
const REMOVED_KEY = randomBytes(16).toString("base64url");

const secret = photoSecret([personKey]);
const publicPhotos = `${PUBLIC}/photography/optimized/`;
const [image] = readdirSync(publicPhotos);
const sealedImage = seal(secret, readFileSync(publicPhotos + image));
const photo = (name, year, caption) => ({ name, year, caption, width: 2560, height: 1707, thumbnail: `${name}-thumbnail`, large: `${name}-large` });

const PHOTOS = [
  photo("DSC90003", "2026", "Oslo, Norway"),
  photo("DSC90002", "2026", "Cologne, Germany"),
  photo("DSC90001", "2019", "Hanover, Germany"),
];
const index = sealIndex(personKey, secret, PHOTOS);

const gallery = (page) => page.locator(".gallery");
const privatePhotos = (page) => page.locator('.gallery a[id^="private-"]');
const openButton = (page) => page.locator(".private-button");
const dialog = (page) => page.locator(".private-photos");
const input = (page) => page.locator("#private-key");
const problem = (page) => page.locator("#private-problem");
const count = (page) => page.locator(".gallery-count");
const viewer = (page) => page.locator("#lightbox");
const isLoaded = (locator) => locator.evaluate(({ src, naturalWidth }) => src.startsWith("blob:") && naturalWidth > 0);
const storedKey = (page) => page.evaluate(() => localStorage.getItem("photo-key"));

const serve = (route) => {
  const name = new URL(route.request().url()).pathname.slice(FOLDER.length);
  if (name === indexName(personKey)) return route.fulfill({ body: index });
  if (PHOTOS.some(({ thumbnail, large }) => [thumbnail, large].includes(name))) return route.fulfill({ body: sealedImage });
  return route.fulfill({ status: 404, body: "" });
};

test.beforeEach(({ page }) => page.route(`**${FOLDER}**`, serve));

const submitKey = async (page, key) => {
  await openButton(page).click();
  await input(page).fill(key);
  await input(page).press("Enter");
};

test("without a key nothing private is requested, shown or mentioned in the address", async ({ page }) => {
  const requests = [];
  page.on("request", (request) => request.url().includes(FOLDER) && requests.push(request.url()));
  await page.goto(GALLERY);
  await expect(count(page)).toHaveText(/^\d+ photos$/);
  await expect(gallery(page)).toBeVisible();
  await expect(privatePhotos(page)).toHaveCount(0);
  expect(requests).toEqual([]);
});

test("personal link shows the private photos, leaves the address and works again without the key", async ({ page }) => {
  await page.goto(GALLERY);
  const total = await page.locator(".gallery > li").count();
  await page.goto(`${GALLERY}?personal#key=${KEY}`);
  await expect(privatePhotos(page)).toHaveCount(PHOTOS.length);
  await expect(count(page)).toHaveText(`${total + PHOTOS.length} photos`);
  await expect(gallery(page)).toBeVisible();
  await expect(dialog(page)).toBeHidden();
  expect(page.url()).not.toContain(KEY);

  await page.goto(GALLERY);
  await expect(privatePhotos(page)).toHaveCount(PHOTOS.length);
});

test("personal link works while the page is already open", async ({ page }) => {
  await page.goto(GALLERY);
  await expect(page.locator(".private-photos[data-ready]")).toHaveCount(1);
  await page.evaluate((key) => { location.hash = `key=${key}`; }, KEY);
  await expect(privatePhotos(page)).toHaveCount(PHOTOS.length);
  expect(page.url()).not.toContain(KEY);
});

for (const [name, text] of [["key", ` ${KEY} `], ["whole link", `https://thilohohlt.com${LINK}`]]) {
  test(`pasted ${name} shows the private photos and closes the dialog`, async ({ page }) => {
    await page.goto(GALLERY);
    await submitKey(page, text);
    await expect(dialog(page)).toBeHidden();
    await expect(openButton(page)).toBeFocused();
    await expect(privatePhotos(page)).toHaveCount(PHOTOS.length);
    expect(await storedKey(page)).toBe(KEY);
  });
}

test("photos are decrypted when they come into view", async ({ page }) => {
  await page.goto(LINK);
  for (const link of [privatePhotos(page).first(), privatePhotos(page).last()]) {
    await link.evaluate((element) => element.scrollIntoView());
    await expect.poll(() => isLoaded(link.locator("img"))).toBe(true);
  }
  await expect(privatePhotos(page).first().locator("img")).toHaveAttribute("alt", "Oslo, Norway, 2026 (private)");
});

test("private photos stand with the public ones of the same place, and older ones at the end", async ({ page }) => {
  await page.goto(LINK);
  await expect(privatePhotos(page)).toHaveCount(PHOTOS.length);
  const captions = await page.locator(".gallery a").evaluateAll((links) => links.map(({ dataset }) => dataset.caption));
  const cologne = captions.indexOf("Cologne, Germany, 2026 (private)");
  expect(captions[cologne + 1]).toBe("Cologne, Germany, 2026");
  expect(captions[cologne - 1]).not.toMatch(/^Cologne/);
  expect(captions[0]).toBe("Oslo, Norway, 2026 (private)");
  expect(captions[captions.length - 1]).toBe("Hanover, Germany, 2019 (private)");
});

test("filter offers the countries and years of the private photos, also from the address", async ({ page }) => {
  await page.goto(GALLERY);
  await expect(page.locator('[data-filter="year"]')).toBeHidden();
  await page.goto(`${GALLERY}?country=Norway#key=${KEY}`);
  await expect(page.locator(".gallery > li:not([hidden])")).toHaveCount(1);
  await expect(page.locator("#country-value")).toHaveText("Norway");
  const countries = await page.locator("#country-menu button").evaluateAll((all) => all.slice(1).map(({ value }) => value));
  expect(countries).toEqual([...countries].sort());

  await page.locator('[data-filter="year"] .filter-button').click();
  await expect(page.locator("#year-menu button")).toHaveText(["All years", "2026", "2019"]);
  await expect(page.locator("#year-menu button").first()).toBeFocused();
  await page.keyboard.press("ArrowUp");
  await expect(page.locator("#year-menu button").last()).toBeFocused();
});

test("filter that was cleared stays cleared when private photos arrive", async ({ page }) => {
  await page.goto(`${GALLERY}?country=Norway`);
  await expect(page).toHaveURL(new RegExp(`${GALLERY}$`));
  await page.locator('[data-filter="country"] .filter-button').click();
  await page.locator("#country-menu button").first().click();
  await submitKey(page, KEY);
  await expect(privatePhotos(page)).toHaveCount(PHOTOS.length);
  await expect(page.locator("#country-value")).toHaveText("All countries");
});

test("viewer shows a private photo, its address and no original, and pages on to a public one", async ({ page }) => {
  await page.goto(LINK);
  await privatePhotos(page).first().click();
  await expect(viewer(page)).toBeVisible();
  const shown = page.locator("#lightbox figure img:first-child");
  await expect.poll(() => isLoaded(shown)).toBe(true);
  await expect(page.locator(".lightbox-caption")).toHaveText("Oslo, Norway, 2026 (private)");
  await expect(page.locator(".lightbox-original")).toBeHidden();
  await expect(page).toHaveURL(/#private-DSC90003$/);
  await page.keyboard.press("ArrowRight");
  await expect(page.locator(".lightbox-original")).toBeVisible();
  await expect(shown).toHaveAttribute("src", /\.WEBP$/i);
});

test("link to a private photo opens it for someone with access", async ({ page }) => {
  await page.goto(LINK);
  await expect(privatePhotos(page)).toHaveCount(PHOTOS.length);
  await page.goto(`${GALLERY}?linked#private-DSC90002`);
  await expect(viewer(page)).toBeVisible();
  await expect(page.locator(".lightbox-caption")).toHaveText("Cologne, Germany, 2026 (private)");
});

test("key that is not complete or does not work is explained and not saved", async ({ page }) => {
  await page.goto(GALLERY);
  await submitKey(page, KEY.slice(1));
  await expect(problem(page)).toHaveText(/not complete/);
  await input(page).fill(REMOVED_KEY);
  await input(page).press("Enter");
  await expect(problem(page)).toHaveText(/does not work/);
  await expect(input(page)).toHaveAttribute("aria-invalid", "true");
  await expect(input(page)).toBeFocused();
  await expect(privatePhotos(page)).toHaveCount(0);
  expect(await storedKey(page)).toBe(null);
});

test("personal link that does not work says so, and the public photos stay", async ({ page }) => {
  await page.goto(`${GALLERY}#key=${REMOVED_KEY}`);
  await expect(dialog(page)).toBeVisible();
  await expect(problem(page)).toHaveText(/does not work/);
  await expect(gallery(page)).toBeVisible();
});

test("saved key stays when the photos cannot be loaded, and the page does not interrupt", async ({ page }) => {
  await page.goto(LINK);
  await expect(privatePhotos(page)).toHaveCount(PHOTOS.length);
  await page.route(`**${FOLDER}**`, (route) => route.abort());
  await page.goto(GALLERY);
  await expect(page.locator("html[data-unlocking]")).toHaveCount(0);
  await expect(dialog(page)).toBeHidden();
  await openButton(page).click();
  await expect(problem(page)).toHaveText(/could not be loaded/);
  expect(await storedKey(page)).toBe(KEY);
});

test("saved key that no longer works can be removed", async ({ page }) => {
  await page.goto(GALLERY);
  await page.evaluate((key) => localStorage.setItem("photo-key", key), REMOVED_KEY);
  await page.goto(`${GALLERY}?again`);
  await expect(input(page)).toHaveValue(REMOVED_KEY);
  await openButton(page).click();
  await expect(problem(page)).toHaveText(/does not work/);
  await page.locator(".private-forget").click();
  await expect.poll(() => storedKey(page)).toBe(null);
  await openButton(page).click();
  await expect(page.locator(".private-forget")).toBeHidden();
});

const holdBack = async (page, name) => {
  let release;
  const released = new Promise((resolve) => { release = resolve; });
  await page.route(`**${FOLDER}${name}`, async (route) => {
    await released;
    await serve(route);
  });
  return release;
};

test("key entered while the linked one is still being checked shows every photo once", async ({ page }) => {
  const release = await holdBack(page, indexName(personKey));
  await page.goto(LINK);
  await expect(gallery(page)).toBeVisible();
  await submitKey(page, KEY);
  release();
  await expect(dialog(page)).toBeHidden();
  await expect(privatePhotos(page)).toHaveCount(PHOTOS.length);
  await page.waitForLoadState("networkidle");
  await expect(privatePhotos(page)).toHaveCount(PHOTOS.length);
});

test("key someone is typing is not replaced by the old one", async ({ page }) => {
  const release = await holdBack(page, indexName(Buffer.from(REMOVED_KEY, "base64url")));
  const answer = page.waitForResponse(`**${FOLDER}**`);
  await page.goto(`${GALLERY}#key=${REMOVED_KEY}`);
  await expect(gallery(page)).toBeVisible();
  await openButton(page).click();
  await input(page).fill("new key");
  release();
  // By the end of a second request, the page has dealt with the first one.
  await page.evaluate((url) => fetch(url).then(({ status }) => status), (await answer).url());
  await expect(input(page)).toHaveValue("new key");
  await expect(problem(page)).toHaveText("");
});

test("photo that failed to load is loaded when it comes into view or is opened again", async ({ page }) => {
  let isOffline = true;
  await page.route(`**${FOLDER}DSC*`, (route) => (isOffline ? route.abort() : serve(route)));
  await page.goto(LINK);
  const first = privatePhotos(page).first();
  await first.click();
  await expect(viewer(page)).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(viewer(page)).toBeHidden();
  await privatePhotos(page).last().evaluate((link) => link.scrollIntoView());
  // The browser notices that the first one is out of view only with the next frame.
  await page.evaluate(() => new Promise((resolve) => { requestAnimationFrame(() => requestAnimationFrame(resolve)); }));
  isOffline = false;
  await first.evaluate((link) => link.scrollIntoView());
  await expect.poll(() => isLoaded(first.locator("img"))).toBe(true);
  await first.click();
  await expect.poll(() => isLoaded(page.locator("#lightbox figure img:first-child"))).toBe(true);
});

test("gallery does not stay hidden when the answer is slow or the script fails", async ({ page }) => {
  await page.route(`**${FOLDER}**`, () => {});
  await page.goto(LINK);
  await expect(gallery(page)).toBeVisible();
  await page.route("**/private-photos.mjs*", (route) => route.abort());
  await page.goto(`${GALLERY}?blocked#key=${KEY}`);
  await expect(gallery(page)).toBeVisible();
});

test("removing the key removes the photos and the saved key", async ({ page }) => {
  await page.goto(LINK);
  await expect(privatePhotos(page)).toHaveCount(PHOTOS.length);
  await openButton(page).click();
  await expect(page.locator(".private-unlocked")).toContainText("3 private photos are shown");
  await expect(input(page)).toBeHidden();
  await page.locator(".private-forget").click();
  await expect(count(page)).toHaveText(/^\d+ photos$/);
  await expect(privatePhotos(page)).toHaveCount(0);
  expect(await storedKey(page)).toBe(null);
});

test("dialog closes with its button, Escape and a click beside it, and fits the screen", async ({ page }) => {
  await page.goto(GALLERY);
  const closeWays = [
    () => page.locator(".private-close").click(),
    () => page.keyboard.press("Escape"),
    () => page.mouse.click(5, 5),
  ];
  for (const close of closeWays) {
    await openButton(page).click();
    await expect(dialog(page)).toBeVisible();
    await animationsDone(page);
    const { left, right } = await box(dialog(page));
    expect(left).toBeGreaterThan(0);
    expect(right).toBeLessThan(await page.evaluate(() => innerWidth));
    await close();
    await expect(dialog(page)).toBeHidden();
  }
});

test("focus frames in the dialog are not cut off", async ({ page }) => {
  await page.goto(GALLERY);
  await openButton(page).press("Enter");
  await expect(input(page)).toBeFocused();
  for (const selector of ["#private-key", ".private-locked button", ".private-close"]) {
    await page.keyboard.press("Tab");
    expect(await hiddenFocusFrame(page.locator(selector))).toBe(0);
  }
});

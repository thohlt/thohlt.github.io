import { readFileSync, readdirSync } from "node:fs";
import { createKey, sealImage, sealIndex } from "../../private-photos/seal.mjs";
import { animationsDone, box, expect, hiddenFocusFrame, test } from "../helpers.mjs";
import { PUBLIC } from "../site.mjs";

const GALLERY = "/photography/";
const FOLDER = "/photography/private/";

const [KEY, OTHER_KEY, REMOVED_KEY] = [createKey(), createKey(), createKey()];
const LINK = `${GALLERY}#key=${KEY}`;

const publicPhotos = `${PUBLIC}/photography/optimized/`;
const [image] = readdirSync(publicPhotos);
const files = new Map();
const publish = () => {
  const { content, ...access } = sealImage(readFileSync(publicPhotos + image));
  files.set(access.file, content);
  return access;
};
const photo = (name, year, caption) => ({ name, year, caption, width: 2560, height: 1707, thumbnail: publish(), large: publish(), original: { ...publish(), type: "image/webp" } });

const PHOTOS = [
  photo("DSC90003", "2026", "Oslo, Norway"),
  photo("DSC90002", "2026", "Cologne, Germany"),
  photo("DSC90001", "2019", "Hanover, Germany"),
];
files.set("index.json", sealIndex([KEY, OTHER_KEY], PHOTOS));

const gallery = (page) => page.locator(".gallery");
const privatePhotos = (page) => page.locator('.gallery a[id^="private-"]');
const openButton = (page) => page.locator(".private-button");
const dialog = (page) => page.locator(".private-photos");
const input = (page) => page.locator("#private-key");
const state = (page) => page.locator("#private-state");
const submitButton = (page) => page.locator(".private-photos [type=submit]");
const count = (page) => page.locator(".gallery-count");
const viewer = (page) => page.locator("#lightbox");
const filterButton = (page, name) => page.locator(`[data-filter="${name}"] .filter-button`);
const choose = async (page, name, value) => {
  await filterButton(page, name).click();
  await animationsDone(page);
  await page.locator(`#${name}-menu button[value="${value}"]`).click();
};
const visibility = (page) => filterButton(page, "visibility");
const keySaved = (page) => expect.poll(() => page.evaluate(() => localStorage.getItem("private-photos"))).not.toBe(null);
const isLoaded = (locator) => locator.evaluate(({ src, naturalWidth }) => src.startsWith("blob:") && naturalWidth > 0);

const serve = (route) => {
  const body = files.get(new URL(route.request().url()).pathname.slice(FOLDER.length));
  return route.fulfill(body ? { body } : { status: 404, body: "" });
};

test.beforeEach(({ page }) => page.route(`**${FOLDER}**`, serve));

const places = (page) => page.locator(".gallery-place");
const originalLink = (page) => page.locator(".lightbox-original a");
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
  await keySaved(page);

  await page.goto(GALLERY);
  await expect(privatePhotos(page)).toHaveCount(PHOTOS.length);
});

test("everyone with access has a key of their own", async ({ page }) => {
  await page.goto(`${GALLERY}#key=${OTHER_KEY}`);
  await expect(privatePhotos(page)).toHaveCount(PHOTOS.length);
});

test("saved key cannot be read again by any script", async ({ page }) => {
  await page.goto(LINK);
  await keySaved(page);
  const saved = await page.evaluate(async () => {
    const result = (request) => new Promise((resolve, reject) => {
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    const database = await result(indexedDB.open("private-photos"));
    const key = await result(database.transaction("keys").objectStore("keys").get("own"));
    const text = await crypto.subtle.exportKey("raw", key).catch(({ name }) => name);
    return { type: String(key), extractable: key.extractable, text, storage: JSON.stringify({ ...localStorage, ...sessionStorage }), cookie: document.cookie };
  });
  expect(saved).toMatchObject({ type: "[object CryptoKey]", extractable: false, text: expect.stringMatching(/Error$/), cookie: "" });
  expect(saved.storage).not.toContain(KEY.slice(7, 20));
  await expect(input(page)).toHaveValue("");
});

test("padlock makes way for a filter that shows all, only the private or only the public photos", async ({ page }) => {
  await page.goto(GALLERY);
  const total = await page.locator(".gallery > li").count();
  await expect(visibility(page)).toBeHidden();
  await page.goto(LINK);
  await expect(openButton(page)).toBeHidden();
  await expect(visibility(page)).toHaveText("All photos");
  const shown = page.locator(".gallery > li:not([hidden])");
  await expect(shown).toHaveCount(total + PHOTOS.length);
  for (const [choice, number] of [["Private", PHOTOS.length], ["Public", total], ["", total + PHOTOS.length]]) {
    await choose(page, "visibility", choice);
    await expect(shown).toHaveCount(number);
  }
});

test("menus of the filters stay on the screen, whatever is chosen", async ({ page }) => {
  await page.goto(LINK);
  await expect(openButton(page)).toBeHidden();
  for (const choice of ["Public", "Private"]) {
    await choose(page, "visibility", choice);
    for (const name of ["country", "visibility", "year"]) {
      await filterButton(page, name).click();
      await expect(page.locator(`#${name}-menu`)).toBeVisible();
      await animationsDone(page);
      const { left, right } = await box(page.locator(`#${name}-menu`));
      expect(left).toBeGreaterThanOrEqual(0);
      expect(right).toBeLessThanOrEqual(await page.evaluate(() => document.documentElement.clientWidth));
      await page.keyboard.press("Escape");
      await expect(page.locator(`#${name}-menu`)).toBeHidden();
    }
  }
});

test("visibility filter looks like the country filter and follows it", async ({ page }) => {
  await page.goto(LINK);
  await expect(visibility(page)).toBeVisible();
  const look = (name) => page.locator(`[data-filter="${name}"] .filter-button`).evaluate((button) => {
    const { font, color, padding, borderBottom, background } = getComputedStyle(button);
    return { font, color, padding, borderBottom, background, height: button.offsetHeight };
  });
  expect(await look("visibility")).toEqual(await look("country"));
  expect(await page.locator(".filter").evaluateAll((all) => all.map(({ dataset }) => dataset.filter))).toEqual(["country", "visibility", "year"]);
});

test("address with only the private photos works with a key and shows all photos without one", async ({ page }) => {
  await page.goto(`${GALLERY}?visibility=Private`);
  await expect(page.locator(".gallery > li").first()).toBeVisible();
  await page.goto(`${GALLERY}?visibility=Private#key=${KEY}`);
  await expect(page.locator(".gallery > li:not([hidden])")).toHaveCount(PHOTOS.length);
});

test("personal link works while the page is already open", async ({ page }) => {
  await page.goto(GALLERY);
  await expect(page.locator(".private-photos[data-ready]")).toHaveCount(1);
  await page.evaluate((key) => { location.hash = `key=${key}`; }, KEY);
  await expect(privatePhotos(page)).toHaveCount(PHOTOS.length);
  expect(page.url()).not.toContain(KEY);
});

const PASTED = {
  "key with spaces": ` ${KEY} `,
  "key in two lines": `${KEY.slice(0, 50)}\n${KEY.slice(50)}`,
  "whole link": `https://thilohohlt.com${LINK}`,
};
for (const [name, text] of Object.entries(PASTED)) {
  test(`pasted ${name} works, says so and shows the private photos`, async ({ page }) => {
    await page.goto(GALLERY);
    await submitKey(page, text);
    await expect(state(page)).toHaveText("The key works. 3 private photos are now among the others.");
    await expect(input(page)).toBeHidden();
    await expect(submitButton(page)).toBeFocused();
    await expect(submitButton(page)).toHaveText("See the photos");
    await submitButton(page).click();
    await expect(dialog(page)).toBeHidden();
    await expect(visibility(page)).toBeFocused();
    await expect(privatePhotos(page)).toHaveCount(PHOTOS.length);
  });
}

test("key is checked while it is entered, and only a complete one can be submitted", async ({ page }) => {
  let requests = 0;
  page.on("request", (request) => { requests += Number(request.url().includes(FOLDER)); });
  await page.goto(GALLERY);
  await openButton(page).click();
  await expect(submitButton(page)).toBeDisabled();
  const last = KEY.slice(-1) === "0" ? "1" : "0";
  const WRONG = [
    ["pho", "3 of 99 characters", "false"],
    ["password", "A key starts with “photos_”.", "true"],
    [`${KEY.slice(0, 40)}-`, /only letters and digits/, "true"],
    [KEY.slice(0, 72), "72 of 99 characters", "false"],
    [`${KEY}ab`, /^2 too many/, "true"],
    [KEY.slice(0, -1) + last, /wrong or missing/, "true"],
    ["", "", "false"],
  ];
  for (const [text, message, isInvalid] of WRONG) {
    await input(page).fill(text);
    await expect(state(page)).toHaveText(message);
    await expect(input(page)).toHaveAttribute("aria-invalid", isInvalid);
    await expect(submitButton(page)).toBeDisabled();
    await input(page).press("Enter");
  }
  await input(page).fill(KEY);
  await expect(state(page)).toHaveText("Complete. Now check if it works.");
  expect(requests).toBe(0);
  await submitButton(page).click();
  await expect(privatePhotos(page)).toHaveCount(PHOTOS.length);
});

// Playwright has no wheel for emulated phones.
test("page behind the dialog does not scroll, and does again afterwards @desktop", async ({ page }) => {
  await page.goto(GALLERY);
  await openButton(page).click();
  await expect(input(page)).toBeFocused();
  const scroll = async () => {
    await page.mouse.wheel(0, 300);
    await page.evaluate(() => new Promise((resolve) => { requestAnimationFrame(() => requestAnimationFrame(resolve)); }));
    return page.evaluate(() => scrollY);
  };
  expect(await scroll()).toBe(0);
  await page.keyboard.press("Escape");
  await expect(dialog(page)).toBeHidden();
  await expect.poll(scroll).toBeGreaterThan(0);
});

test("page is held still while the dialog is open", async ({ page }) => {
  const overflow = () => page.evaluate(() => getComputedStyle(document.documentElement).overflowY);
  await page.goto(GALLERY);
  const before = await overflow();
  await openButton(page).click();
  expect(await overflow()).toBe("hidden");
  await page.locator(".private-close").click();
  await expect.poll(overflow).toBe(before);
});

test("padlock is large enough for a finger", async ({ page }) => {
  await page.goto(GALLERY);
  const { left, right, top, bottom } = await box(openButton(page));
  expect(Math.min(right - left, bottom - top)).toBeGreaterThanOrEqual(44);
});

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

  await filterButton(page, "year").click();
  await expect(page.locator("#year-menu button")).toHaveText(["All years", "2026", "2019"]);
  await expect(page.locator("#year-menu button").first()).toBeFocused();
  await page.keyboard.press("ArrowUp");
  await expect(page.locator("#year-menu button").last()).toBeFocused();
});

test("filter that was cleared stays cleared when private photos arrive", async ({ page }) => {
  await page.goto(`${GALLERY}?country=Norway`);
  await expect(page).toHaveURL(new RegExp(`${GALLERY}$`));
  await choose(page, "country", "");
  await submitKey(page, KEY);
  await submitButton(page).click();
  await expect(privatePhotos(page)).toHaveCount(PHOTOS.length);
  await expect(page.locator("#country-value")).toHaveText("All countries");
});

test("viewer shows a private photo with its address and pages on to a public one", async ({ page }) => {
  await page.goto(LINK);
  await privatePhotos(page).first().click();
  await expect(viewer(page)).toBeVisible();
  const shown = page.locator("#lightbox figure img:first-child");
  await expect.poll(() => isLoaded(shown)).toBe(true);
  await expect(page.locator(".lightbox-caption")).toHaveText("Oslo, Norway, 2026 (private)");
  await expect(page).toHaveURL(/#private-DSC90003$/);
  await expect(originalLink(page)).not.toHaveAttribute("rel", "external");
  await page.keyboard.press("ArrowRight");
  await expect(originalLink(page)).toHaveAttribute("rel", "external");
  await expect(shown).toHaveAttribute("src", /\.WEBP$/i);
});

test("link to a private photo opens it for someone with access", async ({ page }) => {
  await page.goto(LINK);
  await keySaved(page);
  await page.goto(`${GALLERY}?linked#private-DSC90002`);
  await expect(viewer(page)).toBeVisible();
  await expect(page.locator(".lightbox-caption")).toHaveText("Cologne, Germany, 2026 (private)");
});

test("key without access is explained and not saved", async ({ page }) => {
  await page.goto(GALLERY);
  await submitKey(page, REMOVED_KEY);
  await expect(state(page)).toHaveText(/does not work/);
  await expect(input(page)).toHaveAttribute("aria-invalid", "true");
  await expect(input(page)).toBeFocused();
  await expect(submitButton(page)).toBeDisabled();
  await expect(privatePhotos(page)).toHaveCount(0);
  expect(await page.evaluate(() => localStorage.getItem("private-photos"))).toBe(null);
});

for (const [name, key, message] of [["without access", REMOVED_KEY, /does not work/], ["that was cut off", KEY.slice(0, 80), "80 of 99 characters"]]) {
  test(`personal link ${name} says so, and the public photos stay`, async ({ page }) => {
    await page.goto(`${GALLERY}#key=${key}`);
    await expect(dialog(page)).toBeVisible();
    await expect(state(page)).toHaveText(message);
    await expect(gallery(page)).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.locator("html[data-asking-for-key]")).toHaveCount(0);
  });
}

test("saved key stays when the photos cannot be loaded, and the page does not interrupt", async ({ page }) => {
  await page.goto(LINK);
  await keySaved(page);
  await page.route(`**${FOLDER}**`, (route) => route.abort());
  await page.goto(GALLERY);
  await expect(places(page)).toHaveCount(0);
  await expect(dialog(page)).toBeHidden();
  await expect(visibility(page)).toBeHidden();
  await openButton(page).click();
  await expect(state(page)).toHaveText(/could not be loaded/);
  await page.route(`**${FOLDER}**`, serve);
  await submitButton(page).click();
  await expect(privatePhotos(page)).toHaveCount(PHOTOS.length);
});

test("removed person loses the photos and the saved key, and everyone else keeps theirs", async ({ page }) => {
  await page.goto(`${GALLERY}#key=${OTHER_KEY}`);
  await keySaved(page);
  const changed = sealIndex([KEY], PHOTOS);
  await page.route(`**${FOLDER}index.json`, (route) => route.fulfill({ body: changed }));
  await page.goto(GALLERY);
  await expect.poll(() => page.evaluate(() => localStorage.getItem("private-photos"))).toBe(null);
  await expect(privatePhotos(page)).toHaveCount(0);
  await expect(places(page)).toHaveCount(0);
  await expect(count(page)).toHaveText(/^\d+ photos$/);
  await submitKey(page, KEY);
  await expect(privatePhotos(page)).toHaveCount(PHOTOS.length);
});

test("files that someone changed are not shown", async ({ page }) => {
  const index = JSON.parse(files.get("index.json"));
  const list = Buffer.from(index.photos, "base64");
  list[20] ^= 1;
  await page.route(`**${FOLDER}index.json`, (route) => route.fulfill({ body: JSON.stringify({ ...index, photos: list.toString("base64") }) }));
  await page.goto(LINK);
  await expect(state(page)).toHaveText(/could not be loaded/);
  await expect(privatePhotos(page)).toHaveCount(0);

  // One photo in the place of another.
  await page.route(`**${FOLDER}index.json`, serve);
  await page.route(`**${FOLDER}${PHOTOS[0].thumbnail.file}`, (route) => route.fulfill({ body: files.get(PHOTOS[1].thumbnail.file) }));
  await page.goto(`${GALLERY}?again#key=${KEY}`);
  const [changed, unchanged] = [0, 1].map((position) => privatePhotos(page).nth(position));
  for (const link of [changed, unchanged]) await link.evaluate((element) => element.scrollIntoView());
  await expect.poll(() => isLoaded(unchanged.locator("img"))).toBe(true);
  await page.waitForLoadState("networkidle");
  await expect(changed.locator("img")).toHaveAttribute("src", /^data:/);
});

test("photos are shown without a place to save the key", async ({ page }) => {
  await page.addInitScript(() => { Object.defineProperty(window, "indexedDB", { get: () => { throw new Error("blocked"); } }); });
  await page.goto(LINK);
  await expect(privatePhotos(page)).toHaveCount(PHOTOS.length);
  await page.goto(`${GALLERY}?again`);
  await expect(openButton(page)).toBeVisible();
});

test("photos are shown when the database for the key cannot be opened", async ({ page }) => {
  await page.goto(GALLERY);
  // The browser refuses to open an older version than the one it has.
  await page.evaluate(() => new Promise((resolve, reject) => {
    const opening = indexedDB.open("private-photos", 2);
    opening.onsuccess = () => {
      opening.result.close();
      resolve();
    };
    opening.onerror = reject;
  }));
  await page.goto(`${GALLERY}?again#key=${KEY}`);
  await expect(privatePhotos(page)).toHaveCount(PHOTOS.length);
  await page.waitForLoadState("networkidle");
  expect(await page.evaluate(() => localStorage.getItem("private-photos"))).toBe(null);
});

test("page cannot send anything to another site with a request, an image or a form @desktop", async ({ page }) => {
  await page.goto(GALLERY);
  const requests = [];
  await page.route("https://example.com/**", (route) => {
    requests.push(route.request().url());
    return route.abort();
  });
  // Through the console, because Playwright 1.21 sometimes gets no answer from a page that just blocked a form.
  const blocked = new Set();
  page.on("console", (message) => message.text().startsWith("blocked ") && blocked.add(message.text()));
  await page.evaluate(() => {
    document.addEventListener("securitypolicyviolation", ({ effectiveDirective }) => console.log(`blocked ${effectiveDirective}`));
    fetch("https://example.com/fetch", { mode: "no-cors" }).catch(() => {});
    new Image().src = "https://example.com/image";
    const form = Object.assign(document.createElement("form"), { action: "https://example.com/form", method: "post" });
    document.body.append(form);
    // Firefox throws an error when it blocks this.
    setTimeout(() => form.submit());
  });
  // One for each way. Firefox 98 names another directive for the request.
  await expect.poll(() => blocked.size).toBe(3);
  expect(requests).toEqual([]);
});

test("old link does not take away the photos from someone with a newer key", async ({ page }) => {
  await page.goto(LINK);
  await keySaved(page);
  await page.goto(`${GALLERY}?old#key=${REMOVED_KEY}`);
  await expect(privatePhotos(page)).toHaveCount(PHOTOS.length);
  await expect(dialog(page)).toBeHidden();
});

test("places and years that only private photos have stay out of the address", async ({ page }) => {
  await page.goto(LINK);
  await expect(openButton(page)).toBeHidden();
  const pick = async (name, value) => {
    await choose(page, name, value);
    await expect(page.locator(`#${name}-value`)).toHaveText(value);
  };
  await pick("country", "Norway");
  await expect(page.locator(".gallery > li:not([hidden])")).toHaveCount(1);
  expect(page.url()).not.toContain("Norway");
  await pick("country", "Germany");
  await expect(page).toHaveURL(/country=Germany/);
  await pick("year", "2019");
  expect(page.url()).not.toContain("2019");
});

test("dragging a finger on the dialog does not move the page, and the key can still be scrolled", async ({ page }) => {
  await page.goto(GALLERY);
  await openButton(page).click();
  const isStopped = (selector) => page.locator(selector).evaluate((element) => {
    const event = Object.assign(new Event("touchmove", { bubbles: true, cancelable: true }), { touches: [{}] });
    return !element.dispatchEvent(event);
  });
  expect(await isStopped("#private-hint")).toBe(true);
  expect(await isStopped(".private-photos")).toBe(true);
  expect(await isStopped("#private-key")).toBe(false);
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
  const release = await holdBack(page, "index.json");
  await page.goto(LINK);
  await expect(gallery(page)).toBeVisible();
  await submitKey(page, KEY);
  await expect(state(page)).toHaveText("Checking the key…");
  release();
  await expect(state(page)).toHaveText(/^The key works/);
  await expect(privatePhotos(page)).toHaveCount(PHOTOS.length);
  await page.waitForLoadState("networkidle");
  await expect(privatePhotos(page)).toHaveCount(PHOTOS.length);
});

test("key someone is typing is not replaced by the old one", async ({ page }) => {
  const release = await holdBack(page, "index.json");
  const answer = page.waitForResponse(`**${FOLDER}**`);
  await page.goto(`${GALLERY}#key=${REMOVED_KEY}`);
  await expect(gallery(page)).toBeVisible();
  await openButton(page).click();
  await input(page).fill("photos_new");
  release();
  // By the end of a second request, the page has dealt with the first one.
  await page.evaluate((url) => fetch(url).then(({ status }) => status), (await answer).url());
  await expect(input(page)).toHaveValue("photos_new");
  await expect(state(page)).toHaveText("10 of 99 characters");
});

test("photo that failed to load is loaded when it comes into view or is opened again", async ({ page }) => {
  let isOffline = true;
  await page.route((url) => url.pathname.startsWith(FOLDER) && !url.pathname.endsWith("index.json"), (route) => (isOffline ? route.abort() : serve(route)));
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

test("public photos and the places of the private ones are there before the answer, and nothing moves", async ({ page }) => {
  await page.goto(LINK);
  await keySaved(page);
  const release = await holdBack(page, "index.json");
  await page.goto(GALLERY);
  await expect(places(page)).toHaveCount(PHOTOS.length);
  await expect(gallery(page).locator("img").first()).toBeVisible();
  await expect(openButton(page)).toBeHidden();
  await expect(visibility(page)).toBeVisible();
  const total = await page.locator(".gallery > li").count();
  await expect(count(page)).toHaveText(`${total} photos`);
  const boxes = () => page.locator(".gallery > li, .gallery-filter > *").evaluateAll((all) => all.map(({ offsetTop, offsetLeft, offsetWidth, offsetHeight }) => [offsetTop, offsetLeft, offsetWidth, offsetHeight]));
  const before = await boxes();
  release();
  await expect(privatePhotos(page)).toHaveCount(PHOTOS.length);
  await expect(places(page)).toHaveCount(0);
  // Safari 15 rounds the height of a photo to whole pixels.
  const moved = (await boxes()).flat().map((value, index) => Math.abs(value - before.flat()[index]));
  expect(Math.max(...moved)).toBeLessThanOrEqual(PHOTOS.length);
});

test("empty place keeps its height under the pointer @desktop", async ({ page }) => {
  // One photo in a row, so no other one holds the height.
  await page.setViewportSize({ width: 600, height: 800 });
  await page.goto(LINK);
  await keySaved(page);
  await page.route(`**${FOLDER}**`, () => {});
  await page.goto(GALLERY);
  const place = places(page).first();
  const height = () => place.evaluate(({ offsetHeight }) => offsetHeight);
  const before = await height();
  const { left, top } = await box(place);
  await page.mouse.move(left + 50, top + 50);
  await page.evaluate(() => new Promise((resolve) => { requestAnimationFrame(() => requestAnimationFrame(resolve)); }));
  expect(await height()).toBe(before);
});

test("photos published since the last visit are shown in the right places", async ({ page }) => {
  await page.goto(LINK);
  await keySaved(page);
  const changed = sealIndex([KEY], [photo("DSC90004", "2026", "Bergen, Norway"), ...PHOTOS.slice(1)]);
  await page.route(`**${FOLDER}index.json`, (route) => route.fulfill({ body: changed }));
  await page.goto(GALLERY);
  await expect(privatePhotos(page).first()).toHaveAttribute("id", "private-DSC90004");
  await expect(privatePhotos(page)).toHaveCount(PHOTOS.length);
  await expect(places(page)).toHaveCount(0);
});

test("without the script for private photos, no empty places stay", async ({ page }) => {
  await page.goto(LINK);
  await keySaved(page);
  await page.route("**/private-photos.mjs*", (route) => route.abort());
  await page.goto(GALLERY);
  await expect(places(page)).toHaveCount(0);
  await expect(gallery(page)).toBeVisible();
  await expect(count(page)).toHaveText(`${await page.locator(".gallery > li").count()} photos`);
});

test("key works before there are any private photos", async ({ page }) => {
  const empty = sealIndex([KEY], []);
  await page.route(`**${FOLDER}index.json`, (route) => route.fulfill({ body: empty }));
  await page.goto(GALLERY);
  await submitKey(page, KEY);
  await expect(state(page)).toHaveText("The key works. There are no private photos yet.");
  await submitButton(page).click();
  await expect(dialog(page)).toBeHidden();
  await expect(openButton(page)).toBeFocused();
});

test("focus goes to the filter when the dialog was closed before the answer", async ({ page }) => {
  await page.goto(GALLERY);
  const release = await holdBack(page, "index.json");
  await submitKey(page, KEY);
  await page.keyboard.press("Escape");
  await expect(dialog(page)).toBeHidden();
  release();
  await expect(privatePhotos(page)).toHaveCount(PHOTOS.length);
  await expect(visibility(page)).toBeFocused();
});

test("key entered after a broken link is checked anew", async ({ page }) => {
  await page.route(`**${FOLDER}index.json`, (route) => route.abort());
  await page.goto(`${GALLERY}#key=${KEY.slice(0, 80)}`);
  await expect(state(page)).toHaveText("80 of 99 characters");
  await page.route(`**${FOLDER}index.json`, serve);
  await input(page).fill(KEY);
  await submitButton(page).click();
  await expect(state(page)).toHaveText(/^The key works/);
});

test("original of a private photo is decrypted and opened in full size, and Back returns to the photo", async ({ page }) => {
  await page.goto(LINK);
  await keySaved(page);
  await privatePhotos(page).first().click();
  await expect(originalLink(page)).toHaveText("Original");
  await originalLink(page).click();
  await page.waitForURL(/^blob:/);
  expect(await page.evaluate(() => document.images[0].naturalWidth)).toBeGreaterThan(2000);
  await page.goBack();
  await expect(viewer(page)).toBeVisible();
  await expect(originalLink(page)).toHaveText("Original");
});

test("original shows its progress and stops when paging on", async ({ page }) => {
  await page.goto(LINK);
  await privatePhotos(page).first().click();
  const release = await holdBack(page, PHOTOS[0].original.file);
  await originalLink(page).click();
  await expect(originalLink(page)).toHaveText("Loading 0%");
  await page.keyboard.press("ArrowRight");
  await expect(originalLink(page)).toHaveText("Original");
  release();
  await page.keyboard.press("ArrowLeft");
  await expect(page.locator(".lightbox-caption")).toHaveText("Oslo, Norway, 2026 (private)");
  await expect(originalLink(page)).toHaveText("Original");
});

test("original that could not be loaded says so and can be tried again", async ({ page }) => {
  await page.goto(LINK);
  await privatePhotos(page).first().click();
  await page.route(`**${FOLDER}${PHOTOS[0].original.file}`, (route) => route.abort());
  await originalLink(page).click();
  await expect(originalLink(page)).toHaveText("Original (could not be loaded)");
  await page.route(`**${FOLDER}${PHOTOS[0].original.file}`, serve);
  await originalLink(page).click();
  await page.waitForURL(/^blob:/);
});

test("photos published before there were originals have no link to one", async ({ page }) => {
  const old = sealIndex([KEY], PHOTOS.map(({ original, ...others }) => (original ? others : undefined)));
  await page.route(`**${FOLDER}index.json`, (route) => route.fulfill({ body: old }));
  await page.goto(LINK);
  await privatePhotos(page).first().click();
  await expect(page.locator(".lightbox-caption")).toHaveText("Oslo, Norway, 2026 (private)");
  await expect(page.locator(".lightbox-original")).toBeHidden();
});

test("filters stand side by side on a phone, with their names above and the count below @phone", async ({ page }) => {
  for (const width of [320, 390]) {
    await page.setViewportSize({ width, height: 800 });
    await page.goto(`${LINK.replace("#", `?${width}#`)}`);
    await expect(visibility(page)).toBeVisible();
    const [country, shown, label, text] = await Promise.all([filterButton(page, "country"), visibility(page), page.locator("#country-label"), count(page)].map(box));
    expect(shown.top).toBe(country.top);
    expect(Math.abs(shown.width - country.width)).toBeLessThan(1);
    expect(label.bottom).toBeLessThanOrEqual(country.top);
    expect(text.top).toBeGreaterThan(shown.bottom);
    expect(country.height).toBeGreaterThanOrEqual(44);
  }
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
  await input(page).fill(KEY);
  for (const selector of ["#private-key", ".private-photos [type=submit]", ".private-close"]) {
    await page.keyboard.press("Tab");
    expect(await hiddenFocusFrame(page.locator(selector))).toBe(0);
  }
});

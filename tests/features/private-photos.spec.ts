import { readFileSync, readdirSync } from "node:fs";
import type { Locator, Page, Route } from "@playwright/test";
import type { Photo, SealedFile } from "../../ts/js/photo-index.mts";
import { createKey, readIndex, sealFile, sealIndex } from "../sealing.ts";
import { type Box, animationsDone, box, createSignal, defined, deviceFor, expect, hiddenFocusFrame, nextFrame, recordProblems, test } from "../helpers.ts";
import { PUBLIC } from "../site.ts";

const GALLERY = "/photos/";
const FOLDER = "/photography/private/";
const ORIGINALS = "https://github.com/thohlt/thohlt.github.io/releases/download/private-originals/";

const [KEY, OTHER_KEY, REMOVED_KEY] = [createKey(), createKey(), createKey()];

const publicPhotos = `${PUBLIC}/photography/optimized/`;
const image = defined(readdirSync(publicPhotos).find((name) => name.startsWith("DSC")));
const files = new Map<string, string | Buffer>();
const publish = (content = readFileSync(publicPhotos + image), type = "image/webp"): SealedFile => {
  const { content: sealed, ...access } = sealFile(content, type);
  files.set(access.file, sealed);
  return access;
};
const photo = (name: string, year: string, caption: string): Required<Omit<Photo, "video">> => ({ name, year, caption, width: 2560, height: 1707, thumbnail: publish(), medium: publish(), large: publish(), original: publish() });

const PHOTOS = [
  photo("DSC90003", "2026", "Oslo, Norway"),
  photo("DSC90002", "2026", "Cologne, Germany"),
  photo("DSC90001", "2019", "Hanover, Germany"),
] as const;
files.set("index.json", sealIndex([KEY, OTHER_KEY], PHOTOS));

const gallery = (page: Page): Locator => page.locator(".gallery");
const privatePhotos = (page: Page): Locator => page.locator('.gallery a[id^="private-"]');
const openButton = (page: Page): Locator => page.locator("#enter-key");
const savedButton = (page: Page): Locator => page.locator("#saved-key");
const dialog = (page: Page): Locator => page.locator('[aria-labelledby="private-title"]');
const savedDialog = (page: Page): Locator => page.locator('[aria-labelledby="saved-title"]');
const input = (page: Page): Locator => page.locator("#private-key");
const state = (page: Page): Locator => page.locator("#private-state");
const submitButton = (page: Page): Locator => dialog(page).locator("[type=submit]");
const count = (page: Page): Locator => page.locator(".gallery-count");
const viewer = (page: Page): Locator => page.locator("#lightbox");
const filterButton = (page: Page, name: string): Locator => page.locator(`[data-filter="${name}"] .filter-button`);
const choose = async (page: Page, name: string, value: string): Promise<void> => {
  await filterButton(page, name).click();
  await animationsDone(page);
  await page.locator(`#${name}-menu button[value="${value}"]`).click();
};
const visibility = (page: Page): Locator => filterButton(page, "visibility");
const keySaved = (page: Page): Promise<void> => expect.poll(() => page.evaluate(() => localStorage.getItem("private-photos"))).not.toBe(null);
const isLoaded = (locator: Locator): Promise<boolean> => locator.evaluate(({ src, naturalWidth }: HTMLImageElement) => src.startsWith("blob:") && naturalWidth > 0);

const serve = (route: Route): Promise<void> => {
  const body = files.get(new URL(route.request().url()).pathname.replace(/.*\//u, ""));
  return route.fulfill(body === undefined ? { status: 404, body: "" } : { body });
};

// As a script, like manage.sh writes them, and without CORS headers, like GitHub.
const serveOriginal = (route: Route): Promise<void> => {
  const content = files.get(route.request().url().slice(ORIGINALS.length)) ?? "";
  return route.fulfill({ contentType: "application/octet-stream", body: `original("${Buffer.from(content).toString("base64")}")` });
};

test.beforeEach(async ({ page }) => {
  await page.route(`**${FOLDER}**`, serve);
  await page.route(`${ORIGINALS}*`, serveOriginal);
});

const places = (page: Page): Locator => page.locator(".gallery-place");
const originalLink = (page: Page): Locator => page.locator(".lightbox-original a");
const submitKey = async (page: Page, key: string): Promise<void> => {
  await openButton(page).click();
  await input(page).fill(key);
  await input(page).press("Enter");
};
const unlock = async (page: Page, { address = GALLERY, key = KEY } = {}): Promise<void> => {
  await page.goto(address);
  await submitKey(page, key);
  await expect(state(page)).toHaveText(/^The key works/u);
  await submitButton(page).click();
  await expect(dialog(page)).toBeHidden();
};

const removeKey = async (page: Page): Promise<void> => {
  await savedButton(page).press("Enter");
  await savedDialog(page).locator("[value=remove]").click();
  await expect(privatePhotos(page)).toHaveCount(0);
};

test("without a key nothing private is requested, shown or mentioned in the address", async ({ page }) => {
  const requests: string[] = [];
  page.on("request", (request) => request.url().includes(FOLDER) && requests.push(request.url()));
  await page.goto(GALLERY);
  await expect(count(page)).toHaveText(/^\d+ photos$/u);
  await expect(gallery(page)).toBeVisible();
  await expect(privatePhotos(page)).toHaveCount(0);
  expect(requests).toEqual([]);
});

test("key shows the private photos and is remembered", async ({ page }) => {
  await page.goto(GALLERY);
  const total = await page.locator(".gallery > li").count();
  await unlock(page);
  await expect(privatePhotos(page)).toHaveCount(PHOTOS.length);
  await expect(count(page)).toHaveText(`${total + PHOTOS.length} photos`);
  await keySaved(page);

  await page.goto(GALLERY);
  await expect(privatePhotos(page)).toHaveCount(PHOTOS.length);
});

test("browser reports nothing while private photos take their places, also with a link to one", async ({ page }) => {
  await unlock(page);
  await keySaved(page);
  const problems = recordProblems(page);
  for (const address of [GALLERY, `${GALLERY}#private-DSC90001`]) {
    await page.goto("/uses/");
    await page.goto(address);
    await expect(privatePhotos(page)).toHaveCount(PHOTOS.length);
  }
  // Safari advises against AES-CBC without a check of its own, which the HMAC is.
  expect(problems.filter((text) => !text.startsWith("AES-CBC"))).toEqual([]);
});

test("everyone with access has a key of their own", async ({ page }) => {
  await unlock(page, { key: OTHER_KEY });
  await expect(privatePhotos(page)).toHaveCount(PHOTOS.length);
});

test("saved key cannot be read again by any script", async ({ page }) => {
  await unlock(page);
  await keySaved(page);
  const saved = await page.evaluate(async () => {
    const result = <Result>(request: IDBRequest<Result>): Promise<Result> => new Promise<Result>((resolve, reject) => {
      request.onsuccess = (): void => { resolve(request.result); };
      request.onerror = (): void => { reject(request.error ?? new Error("Unknown")); };
    });
    const database = await result(indexedDB.open("private-photos"));
    const key: unknown = await result(database.transaction("keys").objectStore("keys").get("own"));
    if (!(key instanceof CryptoKey)) throw new TypeError("No key is saved");
    const text = await crypto.subtle.exportKey("raw", key).catch(String);
    return { extractable: key.extractable, text, storage: JSON.stringify([localStorage, sessionStorage]), cookie: document.cookie };
  });
  expect(saved).toMatchObject({ extractable: false, text: expect.stringMatching(/^\w+Error/u), cookie: "" });
  expect(saved.storage).not.toContain(KEY.slice(7, 20));
  await expect(input(page)).toHaveValue("");
});

test("padlock makes way for a filter that shows all, only the private or only the public photos", async ({ page }) => {
  await page.goto(GALLERY);
  const total = await page.locator(".gallery > li").count();
  await expect(visibility(page)).toBeHidden();
  await unlock(page);
  await expect(openButton(page)).toBeHidden();
  await expect(visibility(page)).toHaveText("All photos");
  const shown = page.locator(".gallery > li:not([hidden])");
  await expect(shown).toHaveCount(total + PHOTOS.length);
  for (const [choice, number] of [["Private", PHOTOS.length], ["Public", total], ["", total + PHOTOS.length]] as const) {
    await choose(page, "visibility", choice);
    await expect(shown).toHaveCount(number);
  }
});

test("menus of the filters stay on the screen, whatever is chosen", async ({ page }) => {
  await unlock(page);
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
  await unlock(page);
  await expect(visibility(page)).toBeVisible();
  const look = (name: string): Promise<Record<string, string | number>> => page.locator(`[data-filter="${name}"] .filter-button`).evaluate((button: HTMLElement) => {
    const { font, color, padding, borderBottom, background } = getComputedStyle(button);
    return { font, color, padding, borderBottom, background, height: button.offsetHeight };
  });
  expect(await look("visibility")).toEqual(await look("country"));
  expect(await page.locator(".filter").evaluateAll((all) => all.map(({ dataset }) => dataset.filter))).toEqual(["country", "visibility", "year"]);
});

test("address with only the private photos works with a key and shows all photos without one", async ({ page }) => {
  await page.goto(`${GALLERY}?visibility=Private`);
  await expect(page.locator(".gallery > li").first()).toBeVisible();
  await unlock(page, { address: `${GALLERY}?visibility=Private` });
  await expect(page.locator(".gallery > li:not([hidden])")).toHaveCount(PHOTOS.length);
});

const PASTED = {
  "key with spaces": ` ${KEY} `,
  "key in two parts": `${KEY.slice(0, 50)} ${KEY.slice(50)}`,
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
    await expect(savedButton(page)).toBeFocused();
    await expect(privatePhotos(page)).toHaveCount(PHOTOS.length);
  });
}

test("key is checked while it is entered, and only a complete one can be submitted", async ({ page }) => {
  let requests = 0;
  page.on("request", (request) => { requests += Number(request.url().includes(FOLDER)); });
  await page.goto(GALLERY);
  await openButton(page).click();
  await expect(submitButton(page)).toBeDisabled();
  const WRONG = [
    ["pho", "3 of 99 characters", "false"],
    ["password", "A key starts with “photos_”.", "true"],
    [`${KEY.slice(0, 40)}-`, /only letters and digits/u, "true"],
    [KEY.slice(0, 72), "72 of 99 characters", "false"],
    [`${KEY}ab`, /^2 too many/u, "true"],
    ["", "", "false"],
  ] as const;
  for (const [text, message, isInvalid] of WRONG) {
    await input(page).fill(text);
    await expect(state(page)).toHaveText(message);
    await expect(input(page)).toHaveAttribute("aria-invalid", isInvalid);
    await expect(submitButton(page)).toBeDisabled();
    await input(page).press("Enter");
  }
  await input(page).fill(KEY);
  await expect(state(page)).toHaveText("99 of 99 characters. Now check if the key works.");
  expect(requests).toBe(0);
  await submitButton(page).click();
  await expect(privatePhotos(page)).toHaveCount(PHOTOS.length);
});

test("only submitting tells a wrong key from a right one, in red or green", async ({ page }) => {
  await page.goto(GALLERY);
  await openButton(page).click();
  const look = (): Promise<{ text: string; color: string }> => state(page).evaluate((element) => ({ text: element.textContent, color: getComputedStyle(element).color }));
  const wrongKey = KEY.slice(0, -1) + (KEY.endsWith("0") ? "1" : "0");
  const typed = [];
  for (const key of [KEY, REMOVED_KEY, wrongKey]) {
    await input(page).fill(key);
    await expect(input(page)).toHaveAttribute("aria-invalid", "false");
    await expect(submitButton(page)).toBeEnabled();
    typed.push(await look());
  }
  expect(typed[1]).toEqual(typed[0]);
  expect(typed[2]).toEqual(typed[0]);

  await submitButton(page).click();
  await expect(state(page)).toHaveText(/a character in it is wrong/u);
  await expect(input(page)).toHaveAttribute("aria-invalid", "true");
  await expect(input(page)).toBeFocused();
  const wrong = (await look()).color;
  await input(page).fill(KEY);
  await submitButton(page).click();
  await expect(state(page)).toHaveText(/^The key works/u);
  expect(new Set([defined(typed[0]).color, wrong, (await look()).color]).size).toBe(3);
});

// Playwright has no wheel for emulated phones.
test("page behind the dialog does not scroll, and does again afterwards @desktop", async ({ page }) => {
  await page.goto(GALLERY);
  await openButton(page).click();
  await expect(input(page)).toBeFocused();
  const scroll = async (): Promise<number> => {
    await page.mouse.wheel(0, 300);
    await nextFrame(page);
    return page.evaluate(() => scrollY);
  };
  expect(await scroll()).toBe(0);
  await page.keyboard.press("Escape");
  await expect(dialog(page)).toBeHidden();
  await expect.poll(scroll).toBeGreaterThan(0);
});

test("page is held still while the dialog is open", async ({ page }) => {
  const overflow = (): Promise<string> => page.evaluate(() => getComputedStyle(document.documentElement).overflowY);
  await page.goto(GALLERY);
  const before = await overflow();
  await openButton(page).click();
  expect(await overflow()).toBe("hidden");
  await dialog(page).locator(".private-close").click();
  await expect.poll(overflow).toBe(before);
});

test("padlock and the button for the saved key have the same size and place, and are large enough for a finger", async ({ page }) => {
  await page.goto(GALLERY);
  const size = async (button: Locator): Promise<Pick<Box, "left" | "width" | "height">> => {
    const { left, right, top, bottom, width, height } = await box(button);
    const isHit = await button.evaluate((element, points) => points.every(([x, y]) => document.elementFromPoint(x, y) === element), [[left - 1.5, top + 9], [right + 1.5, top + 9], [left + 9, top - 1.5], [left + 9, bottom + 1.5]] as const);
    expect(isHit).toBe(true);
    return { left, width, height };
  };
  const before = await size(openButton(page));
  expect(before.width + 4).toBeGreaterThanOrEqual(44);
  await unlock(page);
  expect(await size(savedButton(page))).toEqual(before);
});

test("key can be removed, which hides the private photos and forgets their places", async ({ page }) => {
  await page.goto(GALLERY);
  const total = await page.locator(".gallery > li").count();
  await unlock(page);
  await keySaved(page);
  await choose(page, "visibility", "Private");
  await expect(openButton(page)).toBeHidden();
  await savedButton(page).click();
  await expect(savedDialog(page)).toBeVisible();
  await savedDialog(page).locator(".private-close").click();
  await expect(savedDialog(page)).toBeHidden();
  await expect(privatePhotos(page)).toHaveCount(PHOTOS.length);

  await removeKey(page);
  await expect(page.locator(".gallery > li:not([hidden])")).toHaveCount(total);
  await expect(visibility(page)).toBeHidden();
  await expect(savedButton(page)).toBeHidden();
  await expect(openButton(page)).toBeFocused();
  const saved = await page.evaluate(() => new Promise((resolve) => {
    const opening = indexedDB.open("private-photos");
    opening.onsuccess = (): void => {
      const request = opening.result.transaction("keys").objectStore("keys").count();
      request.onsuccess = (): void => {
        opening.result.close();
        resolve({ keys: request.result, places: localStorage.getItem("private-photos") });
      };
    };
  }));
  expect(saved).toEqual({ keys: 0, places: null });
});

test("removed key can be entered again, and shows nothing once its places are gone", async ({ page }) => {
  await unlock(page);
  await keySaved(page);
  await removeKey(page);
  await submitKey(page, KEY);
  await expect(state(page)).toHaveText(/^The key works/u);
  await expect(privatePhotos(page)).toHaveCount(PHOTOS.length);
  await page.evaluate(() => { localStorage.removeItem("private-photos"); });
  await page.goto(GALLERY);
  await expect(openButton(page)).toBeVisible();
  await expect(privatePhotos(page)).toHaveCount(0);
});

test("photos are decrypted when they come into view", async ({ page }) => {
  await unlock(page);
  for (const link of [privatePhotos(page).first(), privatePhotos(page).last()]) {
    await link.evaluate((element) => { element.scrollIntoView(); });
    await expect.poll(() => isLoaded(link.locator("img"))).toBe(true);
  }
  await expect(privatePhotos(page).first().locator("img")).toHaveAttribute("alt", "Oslo, Norway, 2026 (private)");
});

// Two by three pixels.
const UPRIGHT = Buffer.from("UklGRh4AAABXRUJQVlA4TBEAAAAvAYAAAAdQt/IUr/+BiOh/AAA=", "base64");
const uprightPhoto = (name: string, year: string, caption: string): Photo => ({ ...photo(name, year, caption), width: 1707, height: 2560, thumbnail: publish(UPRIGHT) });

interface Size {
  left: number;
  top: number;
  width: number;
  height: number;
  ratio: number;
}

// Without the tilt, which would make them larger.
const sizesOfPhotos = (page: Page): Promise<Size[]> => page.locator(".gallery > li:not([hidden])").evaluateAll((items: HTMLElement[]) => items.map(({ offsetLeft, offsetTop, offsetWidth, offsetHeight, style }) => {
  const [across, down = 1] = style.getPropertyValue("--ratio").split("/").map(Number);
  return { left: offsetLeft, top: offsetTop, width: offsetWidth, height: offsetHeight, ratio: Number(across) / down };
}));

const gapsBelow = (sizes: Size[]): { size: Size; gap: number }[] => sizes.flatMap((size, index) => {
  const below = sizes.slice(index + 1).find(({ left }) => left === size.left);
  return below ? [{ size, gap: below.top - size.top - size.height }] : [];
});

for (const width of [390, 820, 1440]) {
  test(`upright photos are taller than the others, which keep their size and move up (${width}px) ${deviceFor({ width })}`, async ({ page }) => {
    const mixed = sealIndex([KEY], [
      photo("DSC90009", "2026", "Oslo, Norway"),
      uprightPhoto("DSC90008", "2026", "Oslo, Norway"),
      uprightPhoto("DSC90007", "2026", "Cologne, Germany"),
    ]);
    await page.setViewportSize({ width, height: 800 });
    await page.route(`**${FOLDER}index.json`, (route) => route.fulfill({ body: mixed }));
    await page.goto(GALLERY);
    const usual = defined((await sizesOfPhotos(page))[0]);
    await unlock(page);
    await expect(privatePhotos(page)).toHaveCount(3);
    const upright = privatePhotos(page).nth(1).locator("img");
    await expect.poll(() => isLoaded(upright)).toBe(true);

    const rem = await page.evaluate(() => Number.parseFloat(getComputedStyle(document.documentElement).fontSize));
    const sizes = await sizesOfPhotos(page);
    const isUpright = ({ width: across, height }: Size): boolean => height > across;
    expect(sizes.filter(isUpright)).toHaveLength(2);
    for (const size of sizes) {
      expect(Math.abs(size.width - usual.width)).toBeLessThanOrEqual(1);
      // The white frame is half a rem wide.
      const picture = (size.width - rem) / size.ratio;
      expect(Math.abs(size.height - rem - picture)).toBeLessThanOrEqual(2);
    }
    for (const { size, gap } of gapsBelow(sizes)) {
      // Rows are as high as most photos, so others can be a bit off.
      const tolerance = Math.abs(size.ratio - 3 / 2) < 0.01 ? 2 : rem;
      expect(Math.abs(gap - 1.75 * rem)).toBeLessThanOrEqual(tolerance);
    }
    // Read from the top to the bottom, they are still in their order.
    const tops = sizes.map(({ top }) => top);
    expect(tops).toEqual(tops.toSorted((a, b) => a - b));

    await keySaved(page);
    const release = await holdBack(page, "index.json");
    await page.goto(GALLERY);
    await expect(places(page)).toHaveCount(3);
    const reserved = await sizesOfPhotos(page);
    for (const [index, { top, height }] of reserved.entries()) {
      expect(Math.abs(top - defined(sizes[index]).top)).toBeLessThanOrEqual(1);
      expect(Math.abs(height - defined(sizes[index]).height)).toBeLessThanOrEqual(1);
    }
    release();
  });

  test(`photo that the filter leaves alone stays as large as before (${width}px) ${deviceFor({ width })}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await unlock(page);
    await expect(privatePhotos(page)).toHaveCount(PHOTOS.length);
    const before = defined((await sizesOfPhotos(page))[0]);
    await choose(page, "country", "Norway");
    await expect(page.locator(".gallery > li:not([hidden])")).toHaveCount(1);
    const alone = defined((await sizesOfPhotos(page))[0]);
    expect(alone.left).toBe(before.left);
    // The page may lose its scrollbar.
    expect(Math.abs(alone.width - before.width)).toBeLessThanOrEqual(8);
  });
}

test("private photos stand with the public ones of the same place, and older ones at the end", async ({ page }) => {
  await unlock(page);
  await expect(privatePhotos(page)).toHaveCount(PHOTOS.length);
  const captions = await page.locator(".gallery a").evaluateAll((links) => links.map(({ dataset }) => dataset.caption));
  const cologne = captions.indexOf("Cologne, Germany, 2026 (private)");
  expect(captions[cologne + 1]).toBe("Cologne, Germany, 2026");
  expect(captions[cologne - 1]).not.toMatch(/^Cologne/u);
  expect(captions[0]).toBe("Oslo, Norway, 2026 (private)");
  expect(captions.at(-1)).toBe("Hanover, Germany, 2019 (private)");
});

test("private photos stand with a public video of the same place @desktop", async ({ page }) => {
  await page.route(/\/photos\/$/u, async (route) => {
    const response = await route.fetch();
    await route.fulfill({ response, body: (await response.text()).replaceAll('data-caption="Cologne, Germany, 2026"', 'data-caption="Cologne, Germany, 2026 (video)"') });
  });
  await unlock(page);
  await expect(privatePhotos(page)).toHaveCount(PHOTOS.length);
  const captions = await page.locator(".gallery a").evaluateAll((links) => links.map(({ dataset }) => dataset.caption));
  expect(captions[captions.indexOf("Cologne, Germany, 2026 (private)") + 1]).toBe("Cologne, Germany, 2026 (video)");
});

test("filter offers the countries and years of the private photos, also from the address", async ({ page }) => {
  await page.goto(GALLERY);
  await expect(page.locator('[data-filter="year"]')).toBeHidden();
  await unlock(page, { address: `${GALLERY}?country=Norway` });
  await expect(page.locator(".gallery > li:not([hidden])")).toHaveCount(1);
  await expect(page.locator("#country-value")).toHaveText("Norway");
  const countries = await page.locator("#country-menu button").evaluateAll((all: HTMLButtonElement[]) => all.slice(1).map(({ value }) => value));
  expect(countries).toEqual(countries.toSorted());

  await filterButton(page, "year").click();
  await expect(page.locator("#year-menu button")).toHaveText(["All years", "2026", "2019"]);
  await expect(page.locator("#year-menu button").first()).toBeFocused();
  await page.keyboard.press("ArrowUp");
  await expect(page.locator("#year-menu button").last()).toBeFocused();
});

test("accents work however the computer wrote them", async ({ page }) => {
  const composed = "\u00D6sterreich";
  const index = sealIndex([KEY], [photo("DSC90005", "2026", "Wien, O\u0308sterreich"), photo("DSC90006", "2026", `Linz, ${composed}`)]);
  await page.route(`**${FOLDER}index.json`, (route) => route.fulfill({ body: index }));
  await unlock(page);
  await expect(page.locator(`#country-menu button[value="${composed}"]`)).toHaveCount(1);
  await expect(page.locator(`.gallery > li[data-country="${composed}"]`)).toHaveCount(2);
});

test("filter that was cleared stays cleared when private photos arrive", async ({ page }) => {
  await page.goto(`${GALLERY}?country=Norway`);
  await expect(page).toHaveURL(new RegExp(`${GALLERY}$`, "u"));
  await choose(page, "country", "");
  await submitKey(page, KEY);
  await submitButton(page).click();
  await expect(privatePhotos(page)).toHaveCount(PHOTOS.length);
  await expect(page.locator("#country-value")).toHaveText("All countries");
});

test("viewer shows a private photo with its address and pages on to a public one", async ({ page }) => {
  await unlock(page);
  await privatePhotos(page).first().click();
  await expect(viewer(page)).toBeVisible();
  const shown = page.locator("#lightbox figure img:first-child");
  await expect.poll(() => isLoaded(shown)).toBe(true);
  await expect(page.locator(".lightbox-caption")).toHaveText("Oslo, Norway, 2026 (private)");
  await expect(page).toHaveURL(/#private-DSC90003$/u);
  await expect(originalLink(page)).not.toHaveAttribute("rel", "external");
  await page.keyboard.press("ArrowRight");
  await expect(originalLink(page)).toHaveAttribute("rel", "external");
  await expect(shown).toHaveAttribute("src", /\.WEBP$/iu);
});

test("link to a private photo opens it for someone with access", async ({ page }) => {
  await unlock(page);
  await keySaved(page);
  await page.goto(`${GALLERY}?linked#private-DSC90002`);
  await expect(viewer(page)).toBeVisible();
  await expect(page.locator(".lightbox-caption")).toHaveText("Cologne, Germany, 2026 (private)");
});

test("key without access is explained and not saved", async ({ page }) => {
  await page.goto(GALLERY);
  await submitKey(page, REMOVED_KEY);
  await expect(state(page)).toHaveText(/does not work/u);
  await expect(input(page)).toHaveAttribute("aria-invalid", "true");
  await expect(input(page)).toBeFocused();
  await expect(submitButton(page)).toBeDisabled();
  await expect(privatePhotos(page)).toHaveCount(0);
  expect(await page.evaluate(() => localStorage.getItem("private-photos"))).toBe(null);
});

test("saved key stays when the photos cannot be loaded, and the page does not interrupt", async ({ page }) => {
  await unlock(page);
  await keySaved(page);
  await page.route(`**${FOLDER}**`, (route) => route.abort());
  await page.goto(GALLERY);
  await expect(places(page)).toHaveCount(0);
  await expect(dialog(page)).toBeHidden();
  await expect(visibility(page)).toBeHidden();
  await openButton(page).click();
  await expect(state(page)).toHaveText(/could not be loaded/u);
  await page.route(`**${FOLDER}**`, serve);
  await submitButton(page).click();
  await expect(privatePhotos(page)).toHaveCount(PHOTOS.length);
});

test("saved key can also be removed when the photos cannot be loaded", async ({ page }) => {
  await unlock(page);
  await keySaved(page);
  await page.route(`**${FOLDER}**`, (route) => route.abort());
  await page.goto(GALLERY);
  await expect(openButton(page)).toBeVisible();
  await savedButton(page).click();
  await savedDialog(page).locator("[value=remove]").click();
  await expect(savedButton(page)).toBeHidden();
  expect(await page.evaluate(() => localStorage.getItem("private-photos"))).toBe(null);
});

test("key removed while it is still being checked stays removed", async ({ page }) => {
  await unlock(page);
  await keySaved(page);
  const release = await holdBack(page, "index.json");
  await page.goto(GALLERY);
  await savedButton(page).click();
  await savedDialog(page).locator("[value=remove]").click();
  await expect(openButton(page)).toBeFocused();
  release();
  await page.waitForLoadState("networkidle");
  await expect(openButton(page)).toBeVisible();
  await expect(privatePhotos(page)).toHaveCount(0);
  expect(await page.evaluate(() => localStorage.getItem("private-photos"))).toBe(null);
});

test("removed person loses the photos and the saved key, and everyone else keeps theirs", async ({ page }) => {
  await unlock(page, { key: OTHER_KEY });
  await keySaved(page);
  const changed = sealIndex([KEY], PHOTOS);
  await page.route(`**${FOLDER}index.json`, (route) => route.fulfill({ body: changed }));
  await page.goto(GALLERY);
  await expect.poll(() => page.evaluate(() => localStorage.getItem("private-photos"))).toBe(null);
  await expect(privatePhotos(page)).toHaveCount(0);
  await expect(places(page)).toHaveCount(0);
  await expect(count(page)).toHaveText(/^\d+ photos$/u);
  await submitKey(page, KEY);
  await expect(privatePhotos(page)).toHaveCount(PHOTOS.length);
});

test("files that someone changed are not shown", async ({ page }) => {
  const index = readIndex(files.get("index.json"));
  const list = Buffer.from(index.photos, "base64");
  list.writeUInt8(list.readUInt8(20) ^ 1, 20);
  await page.route(`**${FOLDER}index.json`, (route) => route.fulfill({ body: JSON.stringify({ ...index, photos: list.toString("base64") }) }));
  await page.goto(GALLERY);
  await submitKey(page, KEY);
  await expect(state(page)).toHaveText(/could not be loaded/u);
  await expect(privatePhotos(page)).toHaveCount(0);

  // One photo in the place of another.
  await page.route(`**${FOLDER}index.json`, serve);
  await page.route(`**${FOLDER}${PHOTOS[0].thumbnail.file}`, (route) => route.fulfill({ body: defined(files.get(PHOTOS[1].thumbnail.file)) }));
  await unlock(page);
  const [changed, unchanged] = [privatePhotos(page).nth(0), privatePhotos(page).nth(1)];
  for (const link of [changed, unchanged]) await link.evaluate((element) => { element.scrollIntoView(); });
  await expect.poll(() => isLoaded(unchanged.locator("img"))).toBe(true);
  await page.waitForLoadState("networkidle");
  await expect(changed.locator("img")).toHaveAttribute("src", /^data:/u);
});

test("incomplete list of photos counts as not loaded, and the saved key stays", async ({ page }) => {
  await unlock(page);
  await keySaved(page);
  const incomplete = sealIndex([KEY], [{ name: "DSC90001", year: "2019" }]);
  await page.route(`**${FOLDER}index.json`, (route) => route.fulfill({ body: incomplete }));
  await page.goto(GALLERY);
  await expect(openButton(page)).toBeVisible();
  await expect(savedButton(page)).toBeVisible();
  await expect(privatePhotos(page)).toHaveCount(0);
  await openButton(page).click();
  await expect(state(page)).toHaveText(/could not be loaded/u);
});

test("damaged places of the private photos are ignored", async ({ page }) => {
  await page.goto(GALLERY);
  const total = await page.locator(".gallery > li").count();
  for (const text of ["{", "{}", "null"]) {
    await page.evaluate((saved) => { localStorage.setItem("private-photos", saved); }, text);
    await page.goto(`${GALLERY}?${encodeURIComponent(text)}`);
    await expect(count(page)).toHaveText(`${total} photos`);
    await expect(openButton(page)).toBeVisible();
  }
});

test("photos are shown without a place to save the key", async ({ page }) => {
  await page.addInitScript(() => { Object.defineProperty(window, "indexedDB", { get: () => { throw new Error("blocked"); } }); });
  await unlock(page);
  await expect(privatePhotos(page)).toHaveCount(PHOTOS.length);
  await page.goto(`${GALLERY}?again`);
  await expect(openButton(page)).toBeVisible();
});

test("photos are shown when the database for the key cannot be opened", async ({ page }) => {
  await page.goto(GALLERY);
  // The browser refuses to open an older version than the one it has.
  await page.evaluate(() => new Promise<void>((resolve, reject) => {
    const opening = indexedDB.open("private-photos", 2);
    opening.onsuccess = (): void => {
      opening.result.close();
      resolve();
    };
    opening.onerror = reject;
  }));
  await unlock(page);
  await expect(privatePhotos(page)).toHaveCount(PHOTOS.length);
  await page.waitForLoadState("networkidle");
  expect(await page.evaluate(() => localStorage.getItem("private-photos"))).toBe(null);
});

test("page cannot send anything to another site with a request, an image or a form @desktop", async ({ page }) => {
  await page.goto(GALLERY);
  const requests: string[] = [];
  await page.route("https://example.com/**", (route) => {
    requests.push(route.request().url());
    return route.abort();
  });
  // Through the console, because Playwright sometimes gets no answer from a page that just blocked a form.
  const blocked = new Set();
  page.on("console", (message) => message.text().startsWith("blocked ") && blocked.add(message.text()));
  await page.evaluate(() => {
    document.addEventListener("securitypolicyviolation", ({ effectiveDirective }) => { console.log(`blocked ${effectiveDirective}`); });
    fetch("https://example.com/fetch", { mode: "no-cors" }).catch(() => undefined);
    new Image().src = "https://example.com/image";
    const form = Object.assign(document.createElement("form"), { action: "https://example.com/form", method: "post" });
    document.body.append(form);
    // Firefox throws an error when it blocks this.
    setTimeout(() => { form.submit(); }, 0);
  });
  // One for each way.
  await expect.poll(() => blocked.size).toBe(3);
  expect(requests).toEqual([]);
});

test("places and years that only private photos have stay out of the address", async ({ page }) => {
  await unlock(page);
  await expect(openButton(page)).toBeHidden();
  const pick = async (name: string, value: string): Promise<void> => {
    await choose(page, name, value);
    await expect(page.locator(`#${name}-value`)).toHaveText(value);
  };
  await pick("country", "Norway");
  await expect(page.locator(".gallery > li:not([hidden])")).toHaveCount(1);
  expect(page.url()).not.toContain("Norway");
  await pick("country", "Germany");
  await expect(page).toHaveURL(/country=Germany/u);
  await pick("year", "2019");
  expect(page.url()).not.toContain("2019");
});

test("choices that only private photos have are saved too, but not once the key is removed", async ({ page }) => {
  await unlock(page);
  await keySaved(page);
  await choose(page, "country", "Norway");
  await choose(page, "visibility", "Private");
  const saved = (): Promise<string | null> => page.evaluate(() => localStorage.getItem("photo-filters"));
  await expect.poll(saved).toContain("Private");
  await page.goto("/blog/");
  await page.goto(GALLERY);
  await expect(privatePhotos(page)).toHaveCount(PHOTOS.length);
  await expect(filterButton(page, "country")).toHaveText("Norway");
  await expect(visibility(page)).toHaveText("Private");
  await expect(page.locator(".gallery > li:not([hidden])")).toHaveCount(1);

  await savedButton(page).click();
  await savedDialog(page).locator("[value=remove]").click();
  await expect(privatePhotos(page)).toHaveCount(0);
  await expect.poll(saved).toBe(null);
  await submitKey(page, KEY);
  await expect(privatePhotos(page)).toHaveCount(PHOTOS.length);
  await expect(filterButton(page, "country")).toHaveText("All countries");
});

const savedFilters = async (page: Page): Promise<unknown> => JSON.parse(await page.evaluate(() => localStorage.getItem("photo-filters") ?? "null"));

test("refresh keeps a place that only private photos have, also with one of them open", async ({ page }) => {
  await unlock(page);
  await keySaved(page);
  await choose(page, "visibility", "Private");
  await choose(page, "country", "Germany");
  await choose(page, "year", "2019");
  await expect.poll(() => savedFilters(page)).toEqual({ country: "Germany", visibility: "Private", year: "2019" });
  const shown = page.locator(".gallery > li:not([hidden]) a");
  await page.goto("/blog/");
  await page.goto(GALLERY);
  const reload = async (): Promise<void> => {
    await expect(shown).toHaveCount(1);
    await expect(shown).toHaveAttribute("id", "private-DSC90001");
    await page.reload();
    await expect(filterButton(page, "year")).toHaveText("2019");
  };
  await reload();
  await shown.click();
  await expect(page).toHaveURL(/#private-DSC90001$/u);
  await reload();
  await expect(viewer(page)).toBeVisible();
  await expect(shown).toHaveCount(1);
});

test("link to a private photo opens it although the saved choice would hide it", async ({ page }) => {
  await unlock(page);
  await keySaved(page);
  await choose(page, "visibility", "Public");
  await expect.poll(() => savedFilters(page)).toEqual({ visibility: "Public" });
  await page.goto("/blog/");
  await page.goto(`${GALLERY}#private-DSC90002`);
  await expect(viewer(page)).toBeVisible();
  await expect(visibility(page)).toHaveText("All photos");
});

test("entering a key keeps the saved country, and removing it forgets a choice that can no longer be seen", async ({ page }) => {
  await page.goto(GALLERY);
  await choose(page, "country", "Germany");
  await expect.poll(() => savedFilters(page)).toEqual({ country: "Germany" });
  await page.goto("/blog/");
  const html = await (await page.request.get(GALLERY)).text();
  const other = defined(/data-country="?(?!Germany)([^" >]+)"? /u.exec(html)?.[1]);
  await unlock(page, { address: `${GALLERY}?country=${other}` });
  await keySaved(page);
  expect(await savedFilters(page)).toEqual({ country: "Germany" });

  await choose(page, "visibility", "Public");
  await expect.poll(() => savedFilters(page)).toEqual({ country: other, visibility: "Public" });
  await savedButton(page).click();
  await savedDialog(page).locator("[value=remove]").click();
  await expect(openButton(page)).toBeVisible();
  expect(await savedFilters(page)).toEqual({ country: other });
  expect(page.url()).not.toContain("visibility");
});

test("choice of the private photos is still saved after they could not be loaded once", async ({ page }) => {
  await unlock(page);
  await keySaved(page);
  await choose(page, "visibility", "Private");
  await expect.poll(() => savedFilters(page)).toEqual({ visibility: "Private" });
  await page.route(`**${FOLDER}**`, (route) => route.abort());
  await page.goto("/blog/");
  await page.goto(GALLERY);
  await expect(visibility(page)).toBeHidden();
  await choose(page, "country", "Germany");
  await expect.poll(() => savedFilters(page)).toEqual({ country: "Germany", visibility: "Private" });
  await page.route(`**${FOLDER}**`, serve);
  await page.reload();
  await expect(visibility(page)).toHaveText("Private");
  await expect(filterButton(page, "country")).toHaveText("Germany");
});

const holdBack = async (page: Page, name: string): Promise<() => void> => {
  const released = createSignal();
  await page.route(`**/${name}`, async (route) => {
    await released.given;
    await serve(route);
  });
  return released.give;
};

test("key entered while the saved one is still being checked shows every photo once", async ({ page }) => {
  await unlock(page);
  await keySaved(page);
  // Saved before the page kept the places of the photos, so the padlock is still there.
  await page.evaluate(() => { localStorage.setItem("private-photos", "saved"); });
  const release = await holdBack(page, "index.json");
  await page.goto(GALLERY);
  await submitKey(page, OTHER_KEY);
  await expect(state(page)).toHaveText("Checking the key…");
  release();
  await expect(state(page)).toHaveText(/^The key works/u);
  await page.waitForLoadState("networkidle");
  await expect(privatePhotos(page)).toHaveCount(PHOTOS.length);
});

test("key someone is typing is not replaced by the message about the saved one", async ({ page }) => {
  await unlock(page);
  await keySaved(page);
  await page.evaluate(() => { localStorage.setItem("private-photos", "saved"); });
  const refused = createSignal();
  await page.route(`**${FOLDER}index.json`, async (route) => {
    await refused.given;
    await route.fulfill({ status: 500, body: "" });
  });
  await page.goto(GALLERY);
  await openButton(page).click();
  await input(page).fill("photos_new");
  const answer = page.waitForResponse(`**${FOLDER}index.json`);
  refused.give();
  await answer;
  await page.waitForLoadState("networkidle");
  await expect(input(page)).toHaveValue("photos_new");
  await expect(state(page)).toHaveText("10 of 99 characters");
});

test("key in the address is ignored", async ({ page }) => {
  await page.goto(`${GALLERY}#key=${KEY}`);
  await page.waitForLoadState("networkidle");
  await expect(openButton(page)).toBeVisible();
  await expect(privatePhotos(page)).toHaveCount(0);
});

test("key is hidden while it is entered", async ({ page }) => {
  await page.goto(GALLERY);
  await openButton(page).click();
  await input(page).fill(KEY);
  await expect(input(page)).toHaveAttribute("type", "password");
});

test("photo that failed to load is loaded when it comes into view or is opened again", async ({ page }) => {
  let isOffline = true;
  await page.route((url) => url.pathname.startsWith(FOLDER) && !url.pathname.endsWith("index.json"), (route) => (isOffline ? route.abort() : serve(route)));
  await unlock(page);
  const first = privatePhotos(page).first();
  await first.click();
  await expect(viewer(page)).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(viewer(page)).toBeHidden();
  await privatePhotos(page).last().evaluate((link) => { link.scrollIntoView(); });
  // The browser notices that the first one is out of view only with the next frame.
  await nextFrame(page);
  isOffline = false;
  await first.evaluate((link) => { link.scrollIntoView(); });
  await expect.poll(() => isLoaded(first.locator("img"))).toBe(true);
  await first.click();
  await expect.poll(() => isLoaded(page.locator("#lightbox figure img:first-child"))).toBe(true);
});

test("public photos and the places of the private ones are there before the answer, and nothing moves", async ({ page }) => {
  await unlock(page);
  await keySaved(page);
  const release = await holdBack(page, "index.json");
  await page.goto(GALLERY);
  await expect(places(page)).toHaveCount(PHOTOS.length);
  await expect(gallery(page).locator("img").first()).toBeVisible();
  await expect(openButton(page)).toBeHidden();
  await expect(visibility(page)).toBeVisible();
  const total = await page.locator(".gallery > li").count();
  await expect(count(page)).toHaveText(`${total} photos`);
  const boxes = (): Promise<number[][]> => page.locator(".gallery > li, .gallery-filter > *").evaluateAll((all: HTMLElement[]) => all.map(({ offsetTop, offsetLeft, offsetWidth, offsetHeight }) => [offsetTop, offsetLeft, offsetWidth, offsetHeight]));
  const before = await boxes();
  release();
  await expect(privatePhotos(page)).toHaveCount(PHOTOS.length);
  await expect(places(page)).toHaveCount(0);
  // Safari 15 rounds the height of a photo to whole pixels.
  const moved = (await boxes()).flat().map((value, index) => Math.abs(value - defined(before.flat()[index])));
  expect(Math.max(...moved)).toBeLessThanOrEqual(PHOTOS.length);
});

test("empty place keeps its height under the pointer @desktop", async ({ page }) => {
  // One photo in a row, so no other one holds the height.
  await page.setViewportSize({ width: 600, height: 800 });
  await unlock(page);
  await keySaved(page);
  await page.route(`**${FOLDER}**`, () => undefined);
  await page.goto(GALLERY);
  const place = places(page).first();
  const height = (): Promise<number> => place.evaluate(({ offsetHeight }: HTMLElement) => offsetHeight);
  const before = await height();
  const { left, top } = await box(place);
  await page.mouse.move(left + 50, top + 50);
  await nextFrame(page);
  expect(await height()).toBe(before);
});

test("photos published since the last visit are shown in the right places", async ({ page }) => {
  await unlock(page);
  await keySaved(page);
  const changed = sealIndex([KEY], [photo("DSC90004", "2026", "Bergen, Norway"), ...PHOTOS.slice(1)]);
  await page.route(`**${FOLDER}index.json`, (route) => route.fulfill({ body: changed }));
  await page.goto(GALLERY);
  await expect(privatePhotos(page).first()).toHaveAttribute("id", "private-DSC90004");
  await expect(privatePhotos(page)).toHaveCount(PHOTOS.length);
  await expect(places(page)).toHaveCount(0);
});

test("without the script for private photos, no empty places stay", async ({ page }) => {
  await unlock(page);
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
  await expect(savedButton(page)).toBeFocused();
});

test("focus goes to the button for the saved key when the dialog was closed before the answer", async ({ page }) => {
  await page.goto(GALLERY);
  const release = await holdBack(page, "index.json");
  await submitKey(page, KEY);
  await page.keyboard.press("Escape");
  await expect(dialog(page)).toBeHidden();
  release();
  await expect(privatePhotos(page)).toHaveCount(PHOTOS.length);
  await expect(savedButton(page)).toBeFocused();
});

test("original of a private photo is decrypted and opened in full size, and Back returns to the photo", async ({ page }) => {
  await unlock(page);
  await keySaved(page);
  await privatePhotos(page).first().click();
  await expect(originalLink(page)).toHaveText("Original");
  await originalLink(page).click();
  await page.waitForURL(/^blob:/u);
  expect(await page.evaluate(() => document.images[0]?.naturalWidth)).toBeGreaterThan(2000);
  await page.goBack();
  await expect(viewer(page)).toBeVisible();
  await expect(originalLink(page)).toHaveText("Original");
});

test("original says that it is loading and stops when paging on", async ({ page }) => {
  await unlock(page);
  await privatePhotos(page).first().click();
  await page.route(ORIGINALS + PHOTOS[0].original.file, () => undefined);
  await originalLink(page).click();
  await expect(originalLink(page)).toHaveText("Loading…");
  await expect(page.locator("iframe")).toHaveCount(1);
  await page.keyboard.press("ArrowRight");
  await expect(originalLink(page)).toHaveText("Original");
  await expect(page.locator("iframe")).toHaveCount(0);
  await page.keyboard.press("ArrowLeft");
  await expect(page.locator(".lightbox-caption")).toHaveText("Oslo, Norway, 2026 (private)");
  await expect(originalLink(page)).toHaveText("Original");
});

test("script in place of an original can neither read the page nor pass as a photo", async ({ page }) => {
  await unlock(page);
  await privatePhotos(page).first().click();
  const attempts: string[] = [];
  page.on("console", (message) => { attempts.push(message.text()); });
  await page.route(ORIGINALS + PHOTOS[0].original.file, (route) => route.fulfill({
    contentType: "application/octet-stream",
    body: 'try { parent.document.title; console.log("page read"); } catch { console.log("page closed"); } try { localStorage.length; console.log("storage read"); } catch { console.log("storage closed"); } original(btoa("x".repeat(200)));',
  }));
  await originalLink(page).click();
  await expect(originalLink(page)).toHaveText("Original (could not be loaded)");
  expect(attempts).toEqual(expect.arrayContaining(["page closed", "storage closed"]));
  expect(attempts).not.toContain("page read");
  expect(attempts).not.toContain("storage read");
});

test("original says that it could not be loaded when its frame stays empty", async ({ page }) => {
  await unlock(page);
  await privatePhotos(page).first().click();
  await page.route("**/original-frame/", (route) => route.fulfill({ contentType: "text/html", body: "" }));
  await originalLink(page).click();
  await expect(originalLink(page)).toHaveText("Original (could not be loaded)", { timeout: 15_000 });
});

test("page for originals loads nothing outside its frame", async ({ page }) => {
  const requested: string[] = [];
  page.on("request", (request) => { requested.push(request.url()); });
  await page.goto(`/original-frame/#${PHOTOS[0].original.file}`);
  await page.waitForLoadState("networkidle");
  expect(requested.filter((address) => address.startsWith(ORIGINALS))).toEqual([]);
});

test("original that could not be loaded says so and can be tried again", async ({ page }) => {
  await unlock(page);
  await privatePhotos(page).first().click();
  await page.route(ORIGINALS + PHOTOS[0].original.file, (route) => route.abort());
  await originalLink(page).click();
  await expect(originalLink(page)).toHaveText("Original (could not be loaded)");
  await page.route(ORIGINALS + PHOTOS[0].original.file, serveOriginal);
  await originalLink(page).click();
  await page.waitForURL(/^blob:/u);
});

const isRequested = (page: Page, { file }: SealedFile): Promise<unknown> => page.waitForRequest((request) => request.url().endsWith(file));
const shownAddress = (page: Page): Promise<string> => page.locator("#lightbox figure img:first-child").evaluate(({ src }: HTMLImageElement) => src);

for (const [name, viewport, size, other] of [["phone", { width: 390, height: 800 }, "medium", "large"], ["very large screen", { width: 2560, height: 1700 }, "large", "medium"]] as const) {
  test(`private photo loads only as large as it is shown (${name}) ${deviceFor(viewport)}`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await unlock(page);
    const requested: string[] = [];
    page.on("request", (request) => { requested.push(request.url().replace(/.*\//u, "")); });
    const loaded = isRequested(page, PHOTOS[0][size]);
    await privatePhotos(page).first().click();
    await loaded;
    // The photo beside it comes last.
    await expect.poll(() => requested.length).toBeGreaterThan(1);
    expect(requested).not.toContain(PHOTOS[0][other].file);
  });
}

test("private photo loads its largest file when it is zoomed with two fingers @phone", async ({ page, browserName }) => {
  test.skip(browserName !== "chromium", "only Chromium can pinch in a test");
  await unlock(page);
  await privatePhotos(page).first().click();
  await expect(viewer(page)).toBeVisible();
  await animationsDone(page);
  const before = await shownAddress(page);
  const loaded = isRequested(page, PHOTOS[0].large);
  const client = await page.context().newCDPSession(page);
  await client.send("Input.synthesizePinchGesture", { x: 200, y: 400, scaleFactor: 2 });
  await loaded;
  await expect.poll(() => shownAddress(page)).not.toBe(before);
  expect(await isLoaded(page.locator("#lightbox figure img:first-child"))).toBe(true);
});

test("private photo is loaded larger when the window grows @desktop", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 800 });
  await unlock(page);
  const medium = isRequested(page, PHOTOS[0].medium);
  await privatePhotos(page).first().click();
  await medium;
  await expect(viewer(page)).toBeVisible();
  const large = isRequested(page, PHOTOS[0].large);
  await page.setViewportSize({ width: 2560, height: 1700 });
  await large;
});

test("private photo stays in its smaller size when the larger one cannot be loaded @desktop", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 800 });
  await page.route(`**/${PHOTOS[0].large.file}`, (route) => route.abort());
  await unlock(page);
  await privatePhotos(page).first().click();
  const medium = await privatePhotos(page).first().evaluate((link) => (link instanceof HTMLAnchorElement ? link.decryptPhoto?.("medium") : undefined));
  await expect.poll(() => shownAddress(page)).toBe(medium);
  const failed = page.waitForEvent("requestfailed", (request) => request.url().endsWith(PHOTOS[0].large.file));
  await page.setViewportSize({ width: 2560, height: 1700 });
  await failed;
  await nextFrame(page);
  expect(await shownAddress(page)).toBe(medium);
  expect(await isLoaded(page.locator("#lightbox figure img:first-child"))).toBe(true);
});

test("private photo zoomed before it was loaded ends up in its largest size @phone", async ({ page, browserName }) => {
  test.skip(browserName !== "chromium", "only Chromium can pinch in a test");
  await unlock(page);
  const release = await holdBack(page, PHOTOS[0].medium.file);
  await privatePhotos(page).first().click();
  await expect(viewer(page)).toBeVisible();
  await animationsDone(page);
  const large = page.waitForResponse((response) => response.url().endsWith(PHOTOS[0].large.file));
  const client = await page.context().newCDPSession(page);
  await client.send("Input.synthesizePinchGesture", { x: 200, y: 400, scaleFactor: 2 });
  await large;
  release();
  const largest = await privatePhotos(page).first().evaluate((link) => (link instanceof HTMLAnchorElement ? link.decryptPhoto?.("large") : undefined));
  await expect.poll(() => shownAddress(page)).toBe(largest);
});

test("photos published before there were originals and smaller versions for phones still open, without a link to the original", async ({ page }) => {
  const old = sealIndex([KEY], PHOTOS.map(({ medium, original, ...others }) => others));
  await page.route(`**${FOLDER}index.json`, (route) => route.fulfill({ body: old }));
  await unlock(page);
  await privatePhotos(page).first().click();
  await expect(page.locator(".lightbox-caption")).toHaveText("Oslo, Norway, 2026 (private)");
  await expect.poll(() => isLoaded(page.locator("#lightbox figure img:first-child"))).toBe(true);
  await expect(page.locator(".lightbox-original")).toBeHidden();
});

test("original published before December 28, 2026 is found on the website itself", async ({ page }) => {
  const old = sealIndex([KEY], PHOTOS.map(({ medium, ...others }) => others));
  await page.route(`**${FOLDER}index.json`, (route) => route.fulfill({ body: old }));
  await page.route(`${ORIGINALS}*`, (route) => route.abort());
  await unlock(page);
  await privatePhotos(page).first().click();
  await originalLink(page).click();
  await expect(page).toHaveURL(/^blob:/u);
});

for (const width of [320, 390]) {
  test(`filters stand side by side on a phone ${width}px wide, with their names above and the count below @phone`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await unlock(page);
    await expect(visibility(page)).toBeVisible();
    const [country, shown, label, text] = await Promise.all([box(filterButton(page, "country")), box(visibility(page)), box(page.locator("#country-label")), box(count(page))]);
    expect(shown.top).toBe(country.top);
    expect(Math.abs(shown.width - country.width)).toBeLessThan(1);
    expect(label.bottom).toBeLessThanOrEqual(country.top);
    expect(text.top).toBeGreaterThan(shown.bottom);
    expect(country.height).toBeGreaterThanOrEqual(44);
  });
}

test("dialog closes with its button, Escape and a click beside it, and fits the screen", async ({ page }) => {
  await page.goto(GALLERY);
  const closeWays = [
    (): Promise<void> => dialog(page).locator(".private-close").click(),
    (): Promise<void> => page.keyboard.press("Escape"),
    (): Promise<void> => page.mouse.click(5, 5),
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
  for (const selector of ["#private-key", ".private-photos [type=submit]:not([value])", "[aria-labelledby=private-title] .private-close"]) {
    await page.keyboard.press("Tab");
    expect(await hiddenFocusFrame(page.locator(selector))).toBe(0);
  }
});

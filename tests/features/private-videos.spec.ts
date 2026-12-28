import { readFileSync, readdirSync } from "node:fs";
import type { Locator, Page, Route } from "@playwright/test";
import type { SealedFile } from "../../ts/js/photo-index.mts";
import { animationsDone, defined, expect, test } from "../helpers.ts";
import { createKey, sealFile, sealIndex } from "../sealing.ts";
import { PUBLIC } from "../site.ts";

const ORIGINALS = "https://github.com/thohlt/thohlt.github.io/releases/download/private-originals/";
const KEY = createKey();
const files = new Map<string, string | Buffer>();
const publish = (content: Buffer, type: string): SealedFile => {
  const { content: sealed, ...access } = sealFile(content, type);
  files.set(access.file, sealed);
  return access;
};

const photos = `${PUBLIC}/photography/optimized/`;
const picture = publish(readFileSync(photos + defined(readdirSync(photos).find((name) => name.startsWith("DSC")))), "image/webp");
const sizes = { width: 2560, height: 1707, thumbnail: picture, medium: picture, large: picture };
// 40 seconds of a test picture with a tone, in pieces as manage.sh makes them.
const PIECE_SECONDS = 8;
const folder = new URL("../video/", import.meta.url).pathname;
const pieces = readdirSync(folder).toSorted().map((name) => ({ ...publish(readFileSync(folder + name), "video/mp4"), duration: PIECE_SECONDS }));
const TYPE = 'video/mp4; codecs="avc1.64000c, mp4a.40.2"';
const PARTS = [Buffer.alloc(70_000, "first"), Buffer.alloc(1000, "second")];
const parts = PARTS.map((part) => publish(part, "application/octet-stream"));
files.set("index.json", sealIndex([KEY], [
  { ...sizes, name: "00012", year: "2026", caption: "Oslo, Norway", video: { type: TYPE, pieces, file: "00012.MTS", parts } },
  { ...sizes, name: "DSC90001", year: "2026", caption: "Oslo, Norway", original: picture },
]));

const serveOriginal = (route: Route): Promise<void> => {
  const content = files.get(route.request().url().slice(ORIGINALS.length)) ?? "";
  return route.fulfill({ contentType: "application/octet-stream", body: `original("${Buffer.from(content).toString("base64")}")` });
};

const viewer = (page: Page): Locator => page.locator("#lightbox");
const player = (page: Page): Locator => page.locator("#lightbox video");
const playButton = (page: Page): Locator => page.locator(".lightbox-play");
const originalLink = (page: Page): Locator => page.locator(".lightbox-original a");
const links = (page: Page): Locator => page.locator('.gallery a[id^="private-"]');
const time = (page: Page): Promise<number> => player(page).evaluate((video: HTMLVideoElement) => video.currentTime);

const openVideo = async (page: Page): Promise<void> => {
  await page.goto("/photos/");
  await page.locator("#enter-key").click();
  await page.locator("#private-key").fill(KEY);
  await page.locator("#private-key").press("Enter");
  await expect(page.locator("#private-state")).toHaveText(/^The key works/u);
  await page.locator('[aria-labelledby="private-title"] [type=submit]').click();
  await links(page).first().click();
  await expect(viewer(page)).toBeVisible();
  await animationsDone(page);
};

const requestedPieces = (page: Page): number[] => {
  const requested: number[] = [];
  page.on("request", (request) => {
    const index = pieces.findIndex(({ file }) => request.url() === ORIGINALS + file);
    if (index !== -1) requested.push(index);
  });
  return requested;
};

const expectPlaying = async (page: Page): Promise<void> => {
  await expect.poll(() => time(page), { timeout: 15_000 }).toBeGreaterThan(0.5);
};

test.beforeEach(async ({ page }) => {
  await page.route("**/photography/private/**", (route) => route.fulfill({ body: files.get(route.request().url().replace(/\?.*/u, "").replace(/.*\//u, "")) ?? "" }));
  await page.route(`${ORIGINALS}*`, serveOriginal);
  await page.goto("/photos/");
  const canPlay = await page.evaluate((type) => (window.ManagedMediaSource ?? MediaSource).isTypeSupported(type), TYPE);
  test.skip(!canPlay, "this test browser lacks H.264, which real ones have");
});

test("video shows its first picture and a play button, and a photo has none", async ({ page }) => {
  await openVideo(page);
  await expect(page.locator(".lightbox-caption")).toHaveText("Oslo, Norway, 2026 (private video)");
  await expect(playButton(page)).toBeVisible();
  await expect(playButton(page)).toHaveAccessibleName("Play the video");
  await expect(player(page)).toHaveCount(0);
  const badges = await links(page).evaluateAll((all) => all.map((link) => getComputedStyle(link, "::before").opacity));
  expect(badges).toEqual(["1", "0"]);
  await page.locator(".lightbox-next").click();
  await expect(page.locator(".lightbox-caption")).toHaveText("Oslo, Norway, 2026 (private)");
  await expect(playButton(page)).toBeHidden();
});

test("video plays after its first piece and loads only a little ahead", async ({ page }) => {
  const requested = requestedPieces(page);
  let release = (): void => undefined;
  const held = new Promise<void>((resolve) => { release = resolve; });
  await openVideo(page);
  expect(requested).toEqual([]);
  await page.route(ORIGINALS + defined(pieces[1]).file, async (route) => {
    await held;
    await serveOriginal(route);
  });
  await playButton(page).click();
  await expectPlaying(page);
  await expect(player(page)).toBeFocused();
  await expect(playButton(page)).toBeHidden();
  expect(await player(page).evaluate((video: HTMLVideoElement) => Math.round(video.duration))).toBe(40);
  release();
  await expect.poll(() => requested).toEqual([0, 1, 2]);
  await player(page).evaluate((video: HTMLVideoElement) => { video.currentTime = 34; });
  await expect.poll(() => time(page), { timeout: 15_000 }).toBeGreaterThan(34.5);
  expect(requested).toEqual([0, 1, 2, 4]);
  await expect.poll(() => player(page).evaluate((video: HTMLVideoElement) => video.ended), { timeout: 15_000 }).toBe(true);
});

const tagAtCenterOf = (locator: Locator): Promise<string | undefined> => locator.evaluate((element) => {
  const { x, y, width, height } = element.getBoundingClientRect();
  return document.elementFromPoint(x + width / 2, y + height / 2)?.tagName;
});

test("player covers exactly the picture, but neither the caption nor the buttons", async ({ page }) => {
  await openVideo(page);
  await playButton(page).click();
  await expectPlaying(page);
  expect(await tagAtCenterOf(player(page))).toBe("VIDEO");
  expect(await tagAtCenterOf(page.locator(".lightbox-caption"))).not.toBe("VIDEO");
  expect(await tagAtCenterOf(page.locator(".lightbox-close"))).not.toBe("VIDEO");
  const [video, image] = [await player(page).boundingBox(), await page.locator("#lightbox img").boundingBox()];
  expect(video).toEqual(image);
});

test("arrow keys seek in the player, and paging stops the video", async ({ page }) => {
  await openVideo(page);
  await playButton(page).click();
  await expectPlaying(page);
  await page.keyboard.press("ArrowRight");
  await expect(page.locator(".lightbox-caption")).toContainText("private video");
  await page.locator(".lightbox-next").click();
  await expect(player(page)).toHaveCount(0);
  await page.keyboard.press("ArrowLeft");
  await expect(playButton(page)).toBeVisible();
  await expect(player(page)).toHaveCount(0);
});

test("closing the viewer from the player stops the video and returns to its picture in the gallery", async ({ page }) => {
  const requested = requestedPieces(page);
  await openVideo(page);
  // The first piece never arrives.
  await page.route(`${ORIGINALS}*`, () => undefined);
  await playButton(page).click();
  await expect.poll(() => requested).toEqual([0]);
  await page.keyboard.press("Escape");
  await expect(viewer(page)).toBeHidden();
  await expect(player(page)).toHaveCount(0);
  await expect(page.locator("iframe")).toHaveCount(0);
  await expect(links(page).first()).toBeFocused();
  expect(requested).toEqual([0]);
});

test("piece that fails once is loaded again without a word", async ({ page }) => {
  await openVideo(page);
  await page.route(ORIGINALS + defined(pieces[0]).file, (route) => route.abort(), { times: 1 });
  await playButton(page).click();
  await expectPlaying(page);
  await expect(playButton(page)).toBeHidden();
});

test("video that cannot be loaded says so and can be tried again", async ({ page }) => {
  await openVideo(page);
  await page.route(ORIGINALS + defined(pieces[0]).file, (route) => route.abort());
  await playButton(page).click();
  await expect(playButton(page)).toContainText("The video could not be loaded. Try again.", { timeout: 15_000 });
  await expect(playButton(page)).toHaveAccessibleName("The video could not be loaded. Try again.");
  await expect(playButton(page)).toBeFocused();
  await expect(player(page)).toHaveCount(0);
  await page.unroute(ORIGINALS + defined(pieces[0]).file);
  await playButton(page).click();
  await expectPlaying(page);
});

test("video that loses its connection, even after its end, goes on where it stopped", async ({ page }) => {
  await openVideo(page);
  await playButton(page).click();
  await expectPlaying(page);
  const seek = (seconds: number): Promise<void> => player(page).evaluate((video: HTMLVideoElement, to) => { video.currentTime = to; }, seconds);
  await seek(39);
  await expect.poll(() => player(page).evaluate((video: HTMLVideoElement) => video.ended), { timeout: 15_000 }).toBe(true);
  await page.route(ORIGINALS + defined(pieces[1]).file, (route) => route.abort());
  await seek(12);
  await expect(playButton(page)).toContainText("Try again", { timeout: 15_000 });
  await page.unroute(ORIGINALS + defined(pieces[1]).file);
  await playButton(page).click();
  await expect.poll(() => time(page), { timeout: 15_000 }).toBeGreaterThan(12.5);
  expect(await time(page)).toBeLessThan(20);
});

test("video goes on after its decoder gave up, unless that happens again and again at the same place", async ({ page }) => {
  await openVideo(page);
  await playButton(page).click();
  await expectPlaying(page);
  const failToDecode = (): Promise<void> => player(page).evaluate((video: HTMLVideoElement) => {
    video.currentTime = 20;
    Object.defineProperty(video, "error", { configurable: true, value: { code: MediaError.MEDIA_ERR_DECODE } });
    video.dispatchEvent(new Event("error"));
    Reflect.deleteProperty(video, "error");
  });
  await failToDecode();
  await expect.poll(() => time(page), { timeout: 15_000 }).toBeGreaterThan(20.5);
  await expect(playButton(page)).toBeHidden();
  await player(page).evaluate((video: HTMLVideoElement) => {
    Object.defineProperty(video, "error", { value: { code: MediaError.MEDIA_ERR_DECODE } });
    for (let failures = 0; failures < 4; failures += 1) video.dispatchEvent(new Event("error"));
  });
  await expect(playButton(page)).toContainText("Try again");
});

test("video that the browser cannot play says so", async ({ page }) => {
  await openVideo(page);
  await page.evaluate(() => {
    for (const type of [window.ManagedMediaSource, window.MediaSource]) if (type) type.isTypeSupported = (): boolean => false;
  });
  await playButton(page).click();
  await expect(playButton(page)).toContainText("The video could not be loaded.");
});

test("arrow keys still page after the play button with the focus is gone", async ({ page }) => {
  await openVideo(page);
  await playButton(page).focus();
  await page.keyboard.press("ArrowRight");
  await expect(playButton(page)).toBeHidden();
  await page.keyboard.press("ArrowLeft");
  await expect(playButton(page)).toBeVisible();
});

test("original video is put together from its parts and saved under its name", async ({ page }) => {
  await openVideo(page);
  let release = (): void => undefined;
  const held = new Promise<void>((resolve) => { release = resolve; });
  await page.route(ORIGINALS + defined(parts[1]).file, async (route) => {
    await held;
    await serveOriginal(route);
  });
  await page.clock.install();
  const downloading = page.waitForEvent("download");
  await originalLink(page).click();
  await expect(originalLink(page)).toHaveText("Loading… 50%");
  release();
  const download = await downloading;
  expect(download.suggestedFilename()).toBe("00012.MTS");
  expect(readFileSync(await download.path()).equals(Buffer.concat(PARTS))).toBe(true);
  await expect(originalLink(page)).toHaveText("Original");
  // A minute later, the browser may drop the copy in its memory.
  await page.evaluate(() => { URL.revokeObjectURL = (address): void => { console.log(address); }; });
  const dropped = page.waitForEvent("console", (message) => message.text() === download.url());
  await page.clock.fastForward(60_000);
  await dropped;
});

test("original video that is no longer wanted stops loading", async ({ page }) => {
  const requested: string[] = [];
  page.on("request", (request) => { requested.push(request.url()); });
  await openVideo(page);
  await page.route(ORIGINALS + defined(parts[0]).file, () => undefined);
  await originalLink(page).click();
  await expect(originalLink(page)).toHaveText("Loading…");
  await expect(page.locator("iframe")).toHaveCount(1);
  await page.keyboard.press("ArrowRight");
  await expect(page.locator("iframe")).toHaveCount(0);
  expect(requested).not.toContain(ORIGINALS + defined(parts[1]).file);
});

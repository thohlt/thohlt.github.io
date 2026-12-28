import { readFileSync, readdirSync } from "node:fs";
import type { Locator, Page } from "@playwright/test";
import { animationsDone, defined, expect, test } from "../helpers.ts";

const RELEASE = "https://github.com/thohlt/thohlt.github.io/releases/download/public-videos/";
const TYPE = 'video/mp4; codecs="avc1.64000c, mp4a.40.2"';
// As in private-videos.spec.ts: 40 seconds in pieces of 8. videos.sh would name them by their content.
const folder = new URL("../video/", import.meta.url).pathname;
const pieces = readdirSync(folder).toSorted().map((name) => ({ file: name.padStart(32, "a"), duration: 8, content: readFileSync(folder + name) }));

const firstLink = (page: Page): Locator => page.locator(".gallery a").first();
const playButton = (page: Page): Locator => page.locator(".lightbox-play");
const player = (page: Page): Locator => page.locator("#lightbox video");

// The number of videos on the website can change, so the first photo becomes one. videos.spec.ts tests the template.
const openGallery = async (page: Page, hash = ""): Promise<void> => {
  await page.route(/\/photos\/(?:#.*)?$/u, async (route) => {
    const response = await route.fetch();
    const html = await response.text();
    const body = html.replace(/<a id="[^"]+" href="[^"]+"(\s+data-width=)/u, `<a id="video-00012" href="${RELEASE}00012-web.mp4" data-video="/photography/optimized/00012.json"$1`)
      .replace(/data-original="[^"]+"/u, `data-original="${RELEASE}00012.MTS"`);
    await route.fulfill({ response, body });
  });
  await page.route("/photography/optimized/00012.json", (route) => route.fulfill({ json: { type: TYPE, pieces: pieces.map(({ file, duration }) => ({ file, duration })) } }));
  await page.route(`${RELEASE}*`, (route) => {
    const piece = pieces.find(({ file }) => route.request().url() === RELEASE + file);
    return route.fulfill({ contentType: "application/octet-stream", body: piece ? `original("${piece.content.toString("base64")}")` : "" });
  });
  await page.goto(`/photos/${hash}`);
};

const skipWithoutH264 = async (page: Page): Promise<void> => {
  const canPlay = await page.evaluate((type) => (window.ManagedMediaSource ?? MediaSource).isTypeSupported(type), TYPE);
  test.skip(!canPlay, "this test browser lacks H.264, which real ones have");
};

test("public video has a play symbol in the gallery and plays in the viewer", async ({ page }) => {
  await openGallery(page);
  await skipWithoutH264(page);
  expect(await firstLink(page).evaluate((link) => getComputedStyle(link, "::before").opacity)).toBe("1");
  await firstLink(page).click();
  await animationsDone(page);
  await expect(page.locator(".lightbox-original a")).toHaveAttribute("href", `${RELEASE}00012.MTS`);
  await playButton(page).click();
  await expect.poll(() => player(page).evaluate((video: HTMLVideoElement) => video.currentTime), { timeout: 15_000 }).toBeGreaterThan(0.5);
  expect(await player(page).evaluate((video: HTMLVideoElement) => Math.round(video.duration))).toBe(40);
  expect(await player(page).evaluate((video: HTMLVideoElement) => video.poster)).toMatch(/\.webp$/iu);
});

test("link to a public video opens it with its play button, and the next photo has none", async ({ page }) => {
  await openGallery(page, "#video-00012");
  await expect(playButton(page)).toBeVisible();
  // The page stays covered until then, as with a photo.
  await expect(page.locator("#lightbox")).toHaveAttribute("data-opened-by-link");
  await animationsDone(page);
  await page.keyboard.press("ArrowRight");
  await expect(playButton(page)).toBeHidden();
});

test.describe("without JavaScript", () => {
  test.use({ javaScriptEnabled: false });

  test("public video is a download that any player opens", async ({ page }) => {
    await openGallery(page);
    await expect(firstLink(page)).toHaveAttribute("href", `${RELEASE}00012-web.mp4`);
    expect(defined(await firstLink(page).locator("img").getAttribute("src"))).toMatch(/\.avif$/u);
  });
});

import { mkdir, writeFile } from "node:fs/promises";
import type { Locator, Page } from "@playwright/test";
import { expect, test as base } from "@playwright/test";

export { expect } from "@playwright/test";

export const POST = "/blog/nixos-with-ext4-and-luks/";
export const POST_WITH_IMAGES = "/blog/claude-is-shockingly-competent/";

const COVERAGE_FOLDER = new URL("coverage/", import.meta.url);

export const test = base.extend<{ usesServiceWorker: boolean; blockServiceWorker: void; recordCoverage: void }>({
  usesServiceWorker: [false, { option: true }],
  // It would answer requests before a test can replace them. Playwright 1.21 has no setting for this.
  blockServiceWorker: [async ({ context, usesServiceWorker }, use) => {
    if (!usesServiceWorker) await context.addInitScript(() => { if (navigator.serviceWorker) navigator.serviceWorker.register = () => new Promise(() => {}); });
    await use();
  }, { auto: true }],
  recordCoverage: [async ({ page, browserName, javaScriptEnabled }, use, { testId, workerIndex, retry }) => {
    const isRecording = process.env.COVERAGE && browserName === "chromium" && javaScriptEnabled !== false;
    if (isRecording) await page.coverage.startJSCoverage({ resetOnNavigation: false });
    await use();
    if (!isRecording) return;
    const scripts = await page.coverage.stopJSCoverage();
    await mkdir(COVERAGE_FOLDER, { recursive: true });
    await writeFile(new URL(`${testId}-${workerIndex}-${retry}.json`, COVERAGE_FOLDER), JSON.stringify(scripts));
  }, { auto: true }],
});

export type Box = Record<"top" | "right" | "bottom" | "left" | "width" | "height", number>;

export const box = (locator: Locator): Promise<Box> => locator.evaluate((element) => {
  const { top, right, bottom, left, width, height } = element.getBoundingClientRect();
  return { top, right, bottom, left, width, height };
});

// The addresses the viewer picks from for a photo of the gallery, the smaller file first.
export const largeFiles = (photo: Locator) => photo.evaluate(({ dataset }: HTMLElement) => (
  dataset.srcset!.split(", ").map((file) => new URL(file.split(" ")[0]!, location.href).href)
));

// How far the focus frame reaches past the window or a scrolling parent, which cut it off.
// Browsers show the frame on focus from a script only if the page was last used with the keyboard.
export const hiddenFocusFrame = (locator: Locator) => locator.evaluate((element) => {
  element.blur();
  element.focus();
  if (!element.matches(":focus-visible")) throw new Error("the focus frame does not show");
  const { outlineOffset, outlineWidth } = getComputedStyle(element);
  const reach = parseFloat(outlineOffset) + parseFloat(outlineWidth);
  const { top, right, bottom, left } = element.getBoundingClientRect();
  let hidden = Math.max(reach - top, reach - left, right + reach - innerWidth, bottom + reach - innerHeight);
  for (let parent = element.parentElement!; parent !== document.body; parent = parent.parentElement!) {
    const { overflowX, display } = getComputedStyle(parent);
    if (overflowX === "visible" || display === "contents") continue;
    const edge = parent.getBoundingClientRect();
    hidden = Math.max(hidden, edge.top - top + reach, edge.left - left + reach, right + reach - edge.right, bottom + reach - edge.bottom);
  }
  return Math.max(0, Math.round(hidden));
});

export const animationsDone = async (page: Page) => {
  // In Firefox, animations inside closed details never start.
  // Not with waitForFunction, which the content security policy stops in Playwright 1.21.
  await expect.poll(() => page.evaluate(() => document.getAnimations().every(({ timeline, playState, effect }) => (
    timeline !== document.timeline || playState !== "running" || (effect as KeyframeEffect).target!.closest("details:not([open])")
  )))).toBeTruthy();
  // Safari shows the end of an animation only with the next frame.
  await page.evaluate(() => new Promise((resolve) => { requestAnimationFrame(resolve); }));
};

export const scrollToEnd = (page: Page) => page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight));

export const styleOf = (locator: Locator, property: string, pseudoElement?: string) => locator.evaluate(
  (element, [name, pseudo]) => getComputedStyle(element, pseudo).getPropertyValue(name),
  [property, pseudoElement] as const,
);

// The tag of a test with this window size, see playwright.config.ts.
export const deviceFor = ({ width, height = 800 }: { width: number; height?: number }) => (Math.min(width, height) < 500 && Math.max(width, height) < 1000 ? "@phone" : "@desktop");

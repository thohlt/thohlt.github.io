import { mkdir, writeFile } from "node:fs/promises";
import { test as base } from "@playwright/test";

export { expect } from "@playwright/test";

export const POST = "/blog/nixos-with-ext4-and-luks/";
export const POST_WITH_IMAGES = "/blog/claude-is-shockingly-competent/";

const COVERAGE_FOLDER = new URL("coverage/", import.meta.url);

export const test = base.extend({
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

export const box = (locator) => locator.evaluate((element) => {
  const { top, right, bottom, left, width, height } = element.getBoundingClientRect();
  return { top, right, bottom, left, width, height };
});

export const scrollToEnd = (page) => page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight));

export const styleOf = (locator, property, pseudoElement) => locator.evaluate(
  (element, [name, pseudo]) => getComputedStyle(element, pseudo).getPropertyValue(name),
  [property, pseudoElement],
);

// Resizing a loaded page on an emulated phone hangs WebKit 15.4. safari-desktop runs these tests there.
export const skipWhereResizingHangs = ({ browser, browserName, isMobile }) => {
  test.skip(browserName === "webkit" && isMobile && browser.version().startsWith("15."), "resizing hangs this browser");
};

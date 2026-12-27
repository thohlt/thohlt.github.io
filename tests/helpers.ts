import { mkdir, writeFile } from "node:fs/promises";
import type { Server } from "node:net";
import { type Locator, type Page, test as base, expect } from "@playwright/test";

export { expect } from "@playwright/test";

export const POST = "/blog/nixos-with-ext4-and-luks/";
export const POST_WITH_IMAGES = "/blog/claude-is-shockingly-competent/";

const COVERAGE_FOLDER = new URL("coverage/", import.meta.url);

export const test = base.extend<{ usesServiceWorker: boolean; blockServiceWorker: undefined; recordCoverage: undefined }>({
  usesServiceWorker: [false, { option: true }],
  // It would answer requests before a test can replace them. Playwright 1.21 has no setting for this.
  blockServiceWorker: [async ({ context, usesServiceWorker }, use): Promise<void> => {
    if (!usesServiceWorker) await context.addInitScript(() => { if ("serviceWorker" in navigator) navigator.serviceWorker.register = (): Promise<ServiceWorkerRegistration> => new Promise(() => { /* Never ready. */ }); });
    await use(undefined);
  }, { auto: true }],
  recordCoverage: [async ({ page, browserName, javaScriptEnabled }, use, { testId, workerIndex, retry }): Promise<void> => {
    const isRecording = Boolean(process.env.COVERAGE) && browserName === "chromium" && javaScriptEnabled;
    if (isRecording) await page.coverage.startJSCoverage({ resetOnNavigation: false });
    await use(undefined);
    if (!isRecording) return;
    const scripts = await page.coverage.stopJSCoverage();
    await mkdir(COVERAGE_FOLDER, { recursive: true });
    await writeFile(new URL(`${testId}-${workerIndex}-${retry}.json`, COVERAGE_FOLDER), JSON.stringify(scripts));
  }, { auto: true }],
});

// For what a test takes for granted, so it fails here and not later.
export const defined = <Value>(value: Value | null | undefined): Value => {
  if (value === null || value === undefined) throw new Error("Something the test needs is missing");
  return value;
};

export const attributeOf = async (locator: Locator, name: string): Promise<string> => defined(await locator.getAttribute(name));
export const textOf = async (locator: Locator): Promise<string> => defined(await locator.textContent());

// A promise that the test keeps when it wants to.
export const createSignal = (): { given: Promise<void>; give: () => void } => {
  let resolveGiven = (): void => undefined;
  const given = new Promise<void>((resolve) => { resolveGiven = resolve; });
  return { given, give: (): void => { resolveGiven(); } };
};

export const portOf = (server: Server): number => {
  const address = server.address();
  if (typeof address === "object" && address) return address.port;
  throw new Error("The server has no port");
};

// For addInitScript: as in Safari before 26.
export const withoutAnchors = (): void => {
  const supports = CSS.supports.bind(CSS);
  CSS.supports = (query: string, value?: string): boolean => !query.includes("anchor-name") && (value === undefined ? supports(query) : supports(query, value));
};

// For addInitScript: the installed site. No test browser can install one or pretend to have its display mode,
// so the styles for it get another media query. The script in the head reads it from there.
export const asApp = (media: string | undefined): void => {
  new MutationObserver((_changes, observer) => {
    const styles = document.querySelector("#installed-styles");
    if (!styles) return;
    styles.setAttribute("media", media ?? "all");
    observer.disconnect();
  }).observe(document, { childList: true, subtree: true });
};

// What a change or an end of scrolling causes, the browser does only with the next frame.
export const nextFrame = (page: Page): Promise<void> => page.evaluate(() => new Promise<void>((resolve) => { requestAnimationFrame(() => { requestAnimationFrame(() => { resolve(); }); }); }));

// The animations of what is in elements with this selector.
export const finishAnimationsIn = (page: Page, selector: string): Promise<void> => page.evaluate((container) => {
  for (const animation of document.getAnimations()) {
    if (animation.effect instanceof KeyframeEffect && animation.effect.target?.closest(container)) animation.finish();
  }
}, selector);

export type Box = Record<"top" | "right" | "bottom" | "left" | "width" | "height", number>;

export const box = (locator: Locator): Promise<Box> => locator.evaluate((element) => {
  const { top, right, bottom, left, width, height } = element.getBoundingClientRect();
  return { top, right, bottom, left, width, height };
});

// The addresses the viewer picks from for a photo of the gallery, the smaller file first.
export const largeFiles = (photo: Locator): Promise<string[]> => photo.evaluate(({ dataset }: HTMLElement) => (
  (dataset.srcset ?? "").split(", ").map((file) => new URL(file.replace(/ .*/u, ""), location.href).href)
));

// How far the focus frame reaches past the window or a scrolling parent, which cut it off.
// Browsers show the frame on focus from a script only if the page was last used with the keyboard.
export const hiddenFocusFrame = (locator: Locator): Promise<number> => locator.evaluate((element) => {
  element.blur();
  element.focus();
  if (!element.matches(":focus-visible")) throw new Error("the focus frame does not show");
  const { outlineOffset, outlineWidth } = getComputedStyle(element);
  const reach = Number.parseFloat(outlineOffset) + Number.parseFloat(outlineWidth);
  const { top, right, bottom, left } = element.getBoundingClientRect();
  let hidden = Math.max(reach - top, reach - left, right + reach - innerWidth, bottom + reach - innerHeight);
  for (let parent = element.parentElement; parent && parent !== document.body; parent = parent.parentElement) {
    const { overflowX, display } = getComputedStyle(parent);
    if (overflowX === "visible" || display === "contents") continue;
    const edge = parent.getBoundingClientRect();
    hidden = Math.max(hidden, edge.top - top + reach, edge.left - left + reach, right + reach - edge.right, bottom + reach - edge.bottom);
  }
  return Math.max(0, Math.round(hidden));
});

export const animationsDone = async (page: Page): Promise<void> => {
  // In Firefox, animations inside closed details never start.
  // Not with waitForFunction, which the content security policy stops in Playwright 1.21.
  await expect.poll(() => page.evaluate(() => document.getAnimations().every(({ timeline, playState, effect }) => (
    timeline !== document.timeline || playState !== "running" || (effect instanceof KeyframeEffect && Boolean(effect.target?.closest("details:not([open])")))
  )))).toBeTruthy();
  // Safari shows the end of an animation only with the next frame.
  await page.evaluate(() => new Promise<void>((resolve) => { requestAnimationFrame(() => { resolve(); }); }));
};

export const scrollToEnd = (page: Page): Promise<void> => page.evaluate(() => { scrollTo(0, document.documentElement.scrollHeight); });

export const styleOf = (locator: Locator, property: string, pseudoElement?: string): Promise<string> => locator.evaluate(
  (element, [name, pseudo]) => getComputedStyle(element, pseudo).getPropertyValue(name),
  [property, pseudoElement] as const,
);

// The tag of a test with this window size, see playwright.config.ts.
export const deviceFor = ({ width, height = 800 }: { width: number; height?: number }): "@phone" | "@desktop" => (Math.min(width, height) < 500 && Math.max(width, height) < 1000 ? "@phone" : "@desktop");

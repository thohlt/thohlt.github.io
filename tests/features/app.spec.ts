import { readFile } from "node:fs/promises";
import type { Locator, Page } from "@playwright/test";
import { POST, asApp, box, expect, nextFrame, scrollToEnd, test } from "../helpers.ts";
import { PUBLIC } from "../site.ts";

const PHONE = { width: 390, height: 800 };
const SMALL_PHONE = { width: 320, height: 568 };
const DESKTOP = { width: 1280, height: 800 };

const tabs = (page: Page): Locator => page.locator(".tabs a");
const tab = (page: Page, path: string): Locator => page.locator(`.tabs a[href="${path}"]`);
const shareButton = (page: Page): Locator => page.locator(".share-button");
const scrolled = (page: Page): Promise<number> => page.evaluate(() => scrollY);
const scrollDown = async (page: Page): Promise<void> => {
  await page.evaluate(() => { scrollTo(0, 600); });
  await expect.poll(() => scrolled(page)).toBeGreaterThan(300);
};

test.describe("in a browser", () => {
  for (const javaScriptEnabled of [true, false]) {
    test(`nothing of the app shows ${javaScriptEnabled ? "with" : "without"} JavaScript`, async ({ browser, baseURL }) => {
      const page = await browser.newPage({ javaScriptEnabled, baseURL: baseURL ?? "" });
      await page.goto(POST);
      expect(await page.locator(".app-only").count()).toBeGreaterThan(0);
      await expect(page.locator(".app-only:visible")).toHaveCount(0);
      await page.close();
    });
  }

  test("the page about the app offers the installation if the browser can start it", async ({ page }) => {
    await page.addInitScript(() => { Navigator.prototype.install = (): Promise<void> => { document.title = "installing"; return Promise.resolve(); }; });
    await page.goto("/app/");
    await page.locator("#install button").click();
    await expect(page).toHaveTitle("installing");
    await page.evaluate(() => { dispatchEvent(new Event("appinstalled")); });
    await expect(page.locator("#install [role=status]")).toContainText("Installed");
  });

  test("older Chromium browsers offer the installation, too", async ({ page }) => {
    await page.addInitScript(() => { Reflect.deleteProperty(Navigator.prototype, "install"); });
    await page.goto("/app/");
    const button = page.locator("#install button");
    await expect(page.locator("#install")).toBeHidden();
    const isBannerStopped = await page.evaluate(() => !dispatchEvent(Object.assign(new Event("beforeinstallprompt", { cancelable: true }), {
      prompt: () => { document.title = "asked"; return Promise.reject(new Error("canceled")); },
    })));
    expect(isBannerStopped).toBe(true);
    await button.click();
    await expect(page).toHaveTitle("asked");
    await expect(button).toBeVisible();
  });
});

test.describe("as an app", () => {
  test.beforeEach(({ page }) => page.addInitScript(asApp));

  for (const viewport of [PHONE, SMALL_PHONE]) {
    test(`the menu is a bar with names at the lower edge of a phone (${viewport.width}px) @phone`, async ({ page }) => {
      await page.setViewportSize(viewport);
      await page.goto("/uses/");
      await expect(tabs(page)).toHaveText(["Home", "Blog", "Photos", "Uses", "Favorites"]);
      await expect(tab(page, "/uses/")).toHaveAttribute("aria-current", "page");
      const height = await page.evaluate(() => innerHeight);
      for (const item of await tabs(page).elementHandles()) {
        const place = await item.boundingBox();
        expect(place?.height).toBeGreaterThanOrEqual(48);
        expect(place?.width).toBeGreaterThanOrEqual(48);
        expect((place?.y ?? 0) + (place?.height ?? 0)).toBeCloseTo(height, 0);
      }
      const labels = await page.locator(".tabs .menu-label").evaluateAll((elements) => elements.map((label) => {
        const [text, item] = [label.getBoundingClientRect(), label.closest("a")?.getBoundingClientRect()];
        return { width: text.width, room: item?.width ?? 0 };
      }));
      for (const { width, room } of labels) {
        expect(width).toBeGreaterThan(10);
        expect(width).toBeLessThanOrEqual(room);
      }
    });
  }

  test("the bar covers nothing at the end of the page @phone", async ({ page }) => {
    await page.setViewportSize(PHONE);
    await page.goto("/uses/");
    await scrollToEnd(page);
    await nextFrame(page);
    expect((await box(page.locator(".site-footer .social"))).bottom).toBeLessThan((await box(page.locator(".tabs"))).top);
  });

  test("on larger screens, the app looks like the website @desktop", async ({ page, browser, baseURL }) => {
    const website = await browser.newPage({ baseURL: baseURL ?? "", viewport: DESKTOP });
    await page.setViewportSize(DESKTOP);
    for (const shown of [page, website]) {
      await shown.emulateMedia({ reducedMotion: "reduce" });
      await shown.goto("/uses/");
      await nextFrame(shown);
    }
    await expect(shareButton(page)).toBeVisible();
    // The only difference.
    await shareButton(page).evaluate((button) => { button.remove(); });
    expect((await page.screenshot()).equals(await website.screenshot())).toBe(true);
    await website.close();
  });

  for (const colorScheme of ["light", "dark"] as const) {
    test(`the bar highlights entries like the header of the website, mirrored, in ${colorScheme} mode @phone`, async ({ page, browser, baseURL }) => {
      const website = await browser.newPage({ baseURL: baseURL ?? "", viewport: PHONE, colorScheme, reducedMotion: "reduce" });
      await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
      await page.setViewportSize(PHONE);
      const lookOf = (shown: Page, path: string, edge: "bottom" | "top"): Promise<string[]> => tab(shown, path).evaluate((item, side) => {
        const { backgroundColor, outlineStyle, outlineWidth, outlineOffset, outlineColor, ...style } = getComputedStyle(item);
        const line = side === "top" ? [style.borderTopWidth, style.borderTopColor, style.borderBottomWidth] : [style.borderBottomWidth, style.borderBottomColor, style.borderTopWidth];
        return [backgroundColor, ...line, outlineStyle, outlineWidth, outlineOffset, outlineColor];
      }, edge);
      for (const shown of [page, website]) await shown.goto("/uses/");
      for (const path of ["/uses/", "/blog/"]) expect(await lookOf(page, path, "top")).toEqual(await lookOf(website, path, "bottom"));
      expect(await lookOf(page, "/uses/", "top")).not.toEqual(await lookOf(page, "/blog/", "top"));

      for (const shown of [page, website]) {
        await shown.keyboard.press("Shift");
        await tab(shown, "/blog/").focus();
      }
      expect(await lookOf(page, "/blog/", "top")).toEqual(await lookOf(website, "/blog/", "bottom"));
      await website.close();
    });
  }

  test("the bar highlights only the current entry, also while another one is under the pointer @phone", async ({ page }) => {
    await page.setViewportSize(PHONE);
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto("/");
    const looks = (): Promise<string[]> => tabs(page).evaluateAll((items) => items.map((item) => {
      const { backgroundColor, borderTopColor } = getComputedStyle(item);
      return `${backgroundColor} ${borderTopColor}`;
    }));
    const before = await looks();
    expect(new Set(before.slice(1)).size).toBe(1);
    expect(before[0]).not.toBe(before[1]);
    // Phones leave :hover on the entry that was tapped last, also when they come back to the page.
    await tab(page, "/blog/").hover();
    expect(await tab(page, "/blog/").evaluate((item) => item.matches(":hover"))).toBe(true);
    expect(await looks()).toEqual(before);
  });

  test("nothing but the highlight separates the bar from the page @phone", async ({ page }) => {
    await page.setViewportSize(PHONE);
    await page.goto("/uses/");
    await expect(page.locator(".tabs")).toHaveCSS("border-top-width", "0px");
    await expect(page.locator(".tabs")).toHaveCSS("box-shadow", "none");
  });

  test("the header has the logo, search, feed and theme of the website, and a button to share @phone", async ({ page }) => {
    await page.setViewportSize(PHONE);
    await page.goto(POST);
    const header = await box(page.locator(".site-header"));
    for (const selector of [".home", '.menu a[href="/search/"]', '.menu a[href="/rss.xml"]', ".share-button", ".theme-button"]) {
      await expect(page.locator(selector)).toBeVisible();
      expect((await box(page.locator(selector))).bottom).toBeLessThanOrEqual(header.bottom);
    }
    await expect(page.locator(".site-header :is(a, button):visible")).toHaveCount(10);
  });

  test("back leads from every tab to the home page @phone", async ({ page, baseURL }) => {
    await page.setViewportSize(PHONE);
    await page.goto("/");
    for (const path of ["/blog/", "/uses/", "/favorites/"]) {
      await tab(page, path).click();
      await expect(page).toHaveURL(`${baseURL ?? ""}${path}`);
    }
    await page.goBack();
    await expect(page).toHaveURL(`${baseURL ?? ""}/`);
  });

  for (const hasNavigation of [true, false]) {
    test(`the home tab goes back instead of adding a page ${hasNavigation ? "with" : "without"} the Navigation API @phone`, async ({ page, baseURL }) => {
      if (!hasNavigation) await page.addInitScript(() => { Reflect.deleteProperty(window, "navigation"); });
      await page.setViewportSize(PHONE);
      await page.goto("/");
      await tab(page, "/uses/").click();
      await expect(page).toHaveURL(/\/uses\/$/u);
      await tab(page, "/").click();
      await expect(page).toHaveURL(`${baseURL ?? ""}/`);
      await page.goForward();
      await expect(page).toHaveURL(/\/uses\/$/u);
    });
  }

  test("the home tab leads home if the app opened elsewhere @phone", async ({ page, baseURL }) => {
    await page.setViewportSize(PHONE);
    await page.goto("/uses/");
    await tab(page, "/").click();
    await expect(page).toHaveURL(`${baseURL ?? ""}/`);
  });

  test("a tap on the current tab scrolls to the top without loading the page again @phone", async ({ page }) => {
    await page.setViewportSize(PHONE);
    await page.goto("/");
    await tab(page, "/uses/").click();
    await expect(page).toHaveURL(/\/uses\/$/u);
    await page.evaluate(() => { document.title = "same page"; });
    await scrollDown(page);
    await tab(page, "/uses/").click();
    await expect.poll(() => scrolled(page)).toBe(0);
    await expect(page).toHaveTitle("same page");
  });

  test("the share button opens the menu of the system with the address of the page", async ({ page }) => {
    await page.addInitScript(() => {
      Navigator.prototype.share = ({ url = "" } = {}): Promise<void> => { document.documentElement.setAttribute("data-shared", url); return Promise.reject(new Error("closed")); };
    });
    await page.goto(POST);
    await shareButton(page).click();
    await expect(page.locator("html")).toHaveAttribute("data-shared", page.url());
  });

  for (const [name, isAllowed, message] of [["copies the address", true, "Link copied"], ["says that copying failed", false, "Copy failed"]] as const) {
    test(`without such a menu, the share button ${name}`, async ({ page }) => {
      await page.addInitScript((canCopy) => {
        Reflect.deleteProperty(Navigator.prototype, "share");
        Object.defineProperty(navigator, "clipboard", { value: { writeText: (text: string) => {
          document.documentElement.setAttribute("data-copied-text", text);
          return canCopy ? Promise.resolve() : Promise.reject(new Error("denied"));
        } } });
      }, isAllowed);
      await page.goto(POST);
      await shareButton(page).click();
      await expect(page.locator(".share-status")).toHaveText(message);
      await expect(shareButton(page)).toHaveAttribute("title", message);
      await expect(page.locator("html")).toHaveAttribute("data-copied-text", page.url());
      await expect(shareButton(page)).toHaveAttribute("title", "Share");
      await expect(page.locator(".share-status")).toHaveText("");
    });
  }

  test("the menu works on an old page without the share button @phone", async ({ page }) => {
    const html = (await readFile(`${PUBLIC}/uses/index.html`, "utf8")).replaceAll(/ class="share-(?:button|status)[^"]*"/gu, "");
    await page.route("**/uses/", (route) => route.fulfill({ contentType: "text/html", body: html }));
    await page.setViewportSize(PHONE);
    await page.goto("/uses/");
    await page.evaluate(() => { document.title = "same page"; });
    await scrollDown(page);
    await tab(page, "/uses/").click();
    await expect.poll(() => scrolled(page)).toBe(0);
    await expect(page).toHaveTitle("same page");
  });

  test("the page about the app does not offer to install it again", async ({ page }) => {
    await page.addInitScript(() => { Navigator.prototype.install = (): Promise<void> => Promise.resolve(); });
    await page.goto("/app/");
    await expect(page.locator("#offline-photos")).toBeVisible();
    await expect(page.locator("#install")).toBeHidden();
  });
});

test("a page that moves from the app into the browser gets the look of the website @phone", async ({ page }) => {
  await page.setViewportSize(PHONE);
  await page.emulateMedia({ colorScheme: "light" });
  // The color scheme stands in for the display mode, because tests can change it.
  await page.addInitScript(asApp, "(prefers-color-scheme: light)");
  await page.goto(POST);
  await expect(tab(page, "/")).toBeVisible();
  await page.emulateMedia({ colorScheme: "dark" });
  await expect(tab(page, "/")).toBeHidden();
  await page.emulateMedia({ colorScheme: "light" });
  await expect(tab(page, "/")).toBeVisible();
});

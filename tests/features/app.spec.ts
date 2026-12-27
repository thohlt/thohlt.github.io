import type { Locator, Page } from "@playwright/test";
import { POST, asApp, attributeOf, box, expect, nextFrame, scrollToEnd, test } from "../helpers.ts";

const PHONE = { width: 390, height: 800 };
const SMALL_PHONE = { width: 320, height: 568 };
const DESKTOP = { width: 1280, height: 800 };

const tabs = (page: Page): Locator => page.locator(".tabs a");
const tab = (page: Page, path: string): Locator => page.locator(`.tabs a[href="${path}"]`);
const back = (page: Page): Locator => page.locator(".back");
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
      await expect(page.locator('.menu a[href="/rss.xml"]')).toBeVisible();
      expect(await page.locator(".app-only").count()).toBeGreaterThan(3);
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
      await expect(tabs(page)).toHaveText(["Home", "Blog", "Photography", "Uses", "Favorites"]);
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

  test("the menu stays in the header on larger screens @desktop", async ({ page }) => {
    await page.setViewportSize(DESKTOP);
    await page.goto(POST);
    await expect(tab(page, "/")).toBeHidden();
    await expect(page.locator(".bar-title")).toBeHidden();
    const header = await box(page.locator(".site-header"));
    for (const item of [back(page), page.locator(".home"), tab(page, "/blog/"), shareButton(page)]) {
      await expect(item).toBeVisible();
      expect((await box(item)).bottom).toBeLessThanOrEqual(header.bottom);
    }
  });

  test("pages of the menu have no back button", async ({ page }) => {
    for (const path of ["/", "/photography/"]) {
      await page.goto(path);
      await expect(back(page)).toHaveCount(0);
    }
  });

  for (const hasNavigation of [true, false]) {
    test(`the back button returns to the same place on the page before ${hasNavigation ? "with" : "without"} the Navigation API`, async ({ page }) => {
      if (!hasNavigation) await page.addInitScript(() => { Reflect.deleteProperty(window, "navigation"); });
      await page.goto("/blog/");
      await page.goto("/uses/");
      await scrollDown(page);
      const before = await scrolled(page);
      await page.locator('.site-footer a[href="/privacy-policy/"]').evaluate((link: HTMLElement) => { link.click(); });
      await expect(page).toHaveURL(/\/privacy-policy\/$/u);
      await back(page).click();
      await expect(page).toHaveURL(/\/uses\/$/u);
      // Chrome 101 itself is a line off when it goes back.
      await expect.poll(async () => Math.abs(await scrolled(page) - before)).toBeLessThan(50);
      await page.goForward();
      await expect(page).toHaveURL(/\/privacy-policy\/$/u);
    });
  }

  for (const hasNavigation of [true, false]) {
    test(`after jumps to headings, the back button still leaves the page ${hasNavigation ? "with" : "without"} the Navigation API`, async ({ page }) => {
      if (!hasNavigation) await page.addInitScript(() => { Reflect.deleteProperty(window, "navigation"); });
      await page.goto("/blog/");
      await page.locator(`.content a[href="${POST}"]`).first().evaluate((link: HTMLElement) => { link.click(); });
      await expect(page).toHaveURL(new RegExp(`${POST}$`, "u"));
      for (const index of [1, 2]) {
        const heading = page.locator(".prose h2 a").nth(index);
        await heading.evaluate((link: HTMLElement) => { link.click(); });
        await expect(page).toHaveURL(new RegExp(`${await attributeOf(heading, "href")}$`, "u"));
      }
      await back(page).click();
      await expect(page).toHaveURL(/\/blog\/$/u);
    });
  }

  test("the back button stays a link, so it can open in a new tab", async ({ page }) => {
    await page.goto("/blog/");
    await page.goto(POST);
    const isFollowed = await back(page).evaluate((link) => {
      // Stops only the test from opening a tab.
      let isLink = false;
      addEventListener("click", (event) => {
        isLink = !event.defaultPrevented;
        event.preventDefault();
      }, { once: true });
      link.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, ctrlKey: true }));
      return isLink;
    });
    expect(isFollowed).toBe(true);
  });

  for (const [path, above] of [[POST, "/blog/"], ["/app/", "/"]] as const) {
    test(`the back button of ${path} leads to ${above} if the app opened there`, async ({ page, baseURL }) => {
      await page.goto(path);
      await back(page).click();
      await expect(page).toHaveURL(`${baseURL ?? ""}${above}`);
    });
  }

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

  test("the home tab goes back instead of adding a page @phone", async ({ page, baseURL }) => {
    await page.setViewportSize(PHONE);
    await page.goto("/");
    await tab(page, "/uses/").click();
    await expect(page).toHaveURL(/\/uses\/$/u);
    await tab(page, "/").click();
    await expect(page).toHaveURL(`${baseURL ?? ""}/`);
    await page.goForward();
    await expect(page).toHaveURL(/\/uses\/$/u);
  });

  test("the home tab leads home if the app opened elsewhere @phone", async ({ page, baseURL }) => {
    await page.setViewportSize(PHONE);
    await page.goto("/uses/");
    await tab(page, "/").click();
    await expect(page).toHaveURL(`${baseURL ?? ""}/`);
  });

  test("a tap on the current tab scrolls to the top without loading the page again @phone", async ({ page }) => {
    await page.setViewportSize(PHONE);
    await page.goto("/uses/");
    await page.evaluate(() => { document.title = "same page"; });
    await scrollDown(page);
    await tab(page, "/uses/").click();
    await expect.poll(() => scrolled(page)).toBe(0);
    await expect(page).toHaveTitle("same page");
  });

  test("the title moves into the bar once its heading is out of sight @phone", async ({ page }) => {
    await page.setViewportSize(PHONE);
    await page.goto(POST);
    const title = page.locator(".bar-title");
    await expect(title).toHaveCSS("opacity", "0");
    await scrollDown(page);
    await expect(title).toHaveCSS("opacity", "1");
    await expect(title).toHaveText(await page.locator("h1").innerText());
    // The heading already says it to screen readers.
    await expect(title).toHaveAttribute("aria-hidden", "true");
    await page.evaluate(() => { scrollTo(0, 0); });
    await expect(title).toHaveCSS("opacity", "0");
  });

  test("share opens the menu of the system with the address of the page", async ({ page }) => {
    await page.addInitScript(() => {
      Navigator.prototype.share = ({ url = "" } = {}): Promise<void> => { document.documentElement.setAttribute("data-shared", url); return Promise.reject(new Error("closed")); };
    });
    await page.goto(POST);
    await shareButton(page).click();
    await expect(page.locator("html")).toHaveAttribute("data-shared", page.url());

    await page.goto("/photography/");
    const photo = page.locator(".gallery a").first();
    await photo.click();
    await page.locator(".lightbox-share button").click();
    await expect(page.locator("html")).toHaveAttribute("data-shared", new RegExp(`/photography/.*#${await attributeOf(photo, "id")}$`, "u"));
  });

  for (const [name, isAllowed, message] of [["copies the address", true, "Link copied"], ["says that copying failed", false, "Copy failed"]] as const) {
    test(`without such a menu, share ${name}`, async ({ page }) => {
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

  test("each share button gets its name back after a copy", async ({ page }) => {
    await page.addInitScript(() => {
      Reflect.deleteProperty(Navigator.prototype, "share");
      Object.defineProperty(navigator, "clipboard", { value: { writeText: () => Promise.resolve() } });
    });
    await page.goto("/photography/");
    const viewerButton = page.locator(".lightbox-share button");
    for (const button of [shareButton(page), viewerButton]) await button.evaluate((element: HTMLElement) => { element.click(); });
    await expect(shareButton(page)).toHaveAttribute("title", "Link copied");
    await expect(viewerButton).toHaveText("Link copied");
    await expect(viewerButton).toHaveText("Share");
    await expect(shareButton(page)).toHaveAttribute("title", "Share");
  });

  test("pages below a tab come in from the side, and tabs do not @phone", async ({ page }) => {
    await page.setViewportSize(PHONE);
    await page.addInitScript(() => {
      addEventListener("pagereveal", ({ viewTransition }) => {
        if (viewTransition) requestAnimationFrame(() => { document.documentElement.setAttribute("data-motion", ["motion", ...viewTransition.types].join(" ")); });
      });
    });
    await page.goto("/blog/");
    const isSupported = await page.evaluate(() => "onpagereveal" in window && "navigation" in window && "activation" in window.navigation && CSS.supports("selector(:active-view-transition-type(back))"));
    test.skip(!isSupported, "this browser has no motion between pages, or it cannot tell which page came before");
    const motion = page.locator("html");
    await page.locator('.content a[href^="/blog/"]').first().click();
    await expect(motion).toHaveAttribute("data-motion", "motion deeper");
    await tab(page, "/blog/").click();
    await expect(motion).toHaveAttribute("data-motion", "motion back");
    await tab(page, "/uses/").click();
    await expect(motion).toHaveAttribute("data-motion", "motion");
  });

  test("the page about the app does not offer to install it again", async ({ page }) => {
    await page.addInitScript(() => { Navigator.prototype.install = (): Promise<void> => Promise.resolve(); });
    await page.goto("/app/");
    await expect(page.locator("#offline-photos")).toBeVisible();
    await expect(page.locator("#install")).toBeHidden();
  });
});

test("a page that moves from the app into the browser gets the look of the website @desktop", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "light" });
  // The color scheme stands in for the display mode, because tests can change it.
  await page.addInitScript(asApp, "(prefers-color-scheme: light)");
  await page.goto(POST);
  await expect(shareButton(page)).toBeVisible();
  await page.emulateMedia({ colorScheme: "dark" });
  await expect(shareButton(page)).toBeHidden();
  await page.emulateMedia({ colorScheme: "light" });
  await expect(shareButton(page)).toBeVisible();
});

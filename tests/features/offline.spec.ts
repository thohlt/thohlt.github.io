import { type IncomingMessage, type ServerResponse, createServer } from "node:http";
import { readFile } from "node:fs/promises";
import type { Socket } from "node:net";
import { extname } from "node:path";
import type { Locator, Page } from "@playwright/test";
import { POST, POST_WITH_IMAGES, asApp, expect, portOf, test as base } from "../helpers.ts";
import { PUBLIC, paths } from "../site.ts";

interface Site {
  goDown: () => Promise<void>;
  comeBack: () => Promise<void>;
  // The start of the addresses that get no answer.
  unanswered: string | null;
  replaced: Map<string, string>;
  url: string;
}

const TYPES: Record<string, string> = { ".html": "text/html", ".js": "text/javascript", ".mjs": "text/javascript", ".json": "application/json", ".woff2": "font/woff2", ".webp": "image/webp", ".WEBP": "image/webp", ".avif": "image/avif", ".png": "image/png", ".svg": "image/svg+xml" };

// Its own server, because old browsers cannot take a page with a service worker offline or replace its files.
const test = base.extend<{ site: Site }>({
  usesServiceWorker: true,
  site: async ({}, use) => {
    const answer = async ({ url = "" }: IncomingMessage, response: ServerResponse): Promise<void> => {
      if (site.unanswered !== null && url.startsWith(site.unanswered)) return;
      const { pathname } = new URL(url, "http://localhost");
      const path = pathname.endsWith("/") ? `${pathname}index.html` : pathname;
      try {
        const body = site.replaced.get(pathname) ?? await readFile(PUBLIC + path);
        response.writeHead(200, { "content-type": TYPES[extname(path)] ?? "application/octet-stream", "cache-control": "no-cache" }).end(body);
      } catch {
        response.writeHead(404, { "content-type": "text/html" }).end("<!DOCTYPE html><title>Not found</title>");
      }
    };
    const server = createServer((request, response) => { void answer(request, response); });
    const connections = new Set<Socket>();
    server.on("connection", (connection: Socket) => {
      connections.add(connection);
      connection.on("close", () => { connections.delete(connection); });
    });
    const listen = (port: number): Promise<void> => new Promise((resolve) => { server.listen(port, "localhost", resolve); });
    // New connections are refused. Cutting them instead sometimes breaks all requests of WebKit on Linux (libsoup).
    const goDown = (): Promise<void> => new Promise((resolve) => {
      server.close(() => { resolve(); });
      for (const connection of connections) connection.destroy();
    });
    await listen(0);
    const port = portOf(server);
    const site: Site = { goDown, comeBack: () => listen(port), unanswered: null, replaced: new Map(), url: `http://localhost:${port}` };
    await use(site);
    await goDown();
  },
  baseURL: async ({ site }, use) => use(site.url),
});

test.beforeEach(({ browser, browserName }) => {
  test.skip(browserName === "firefox" && Number.parseInt(browser.version(), 10) < 100, "in Playwright, this Firefox starts service workers but never uses them");
});

const storedFiles = (page: Page): Promise<string[]> => page.evaluate(async () => {
  const names = await caches.keys();
  const lists = await Promise.all(names.map(async (name) => (await caches.open(name)).keys()));
  return lists.flat().map(({ url }) => url.replace(location.origin, ""));
});

// Waits until the page, its scripts and its font are stored.
const visit = async (page: Page, path: string): Promise<void> => {
  await page.goto(path);
  const { pathname } = new URL(page.url());
  const scripts = await page.locator("script[src]").evaluateAll((elements) => elements.map((element) => element.getAttribute("src")));
  await expect.poll(() => storedFiles(page), { timeout: 15_000 }).toEqual(expect.arrayContaining([pathname, ...scripts]));
  await expect.poll(async () => (await storedFiles(page)).some((file) => file.startsWith("/fonts/"))).toBe(true);
};

// The site before the photos moved from /photography/ to /photos/.
const showOldSite = async (site: Site): Promise<void> => {
  const read = (path: string): Promise<string> => readFile(PUBLIC + path, "utf8");
  site.replaced.set("/photography/", await read("/photos/index.html"));
  site.replaced.set("/sitemap.xml", (await read("/sitemap.xml")).replace("/photos/", "/photography/"));
  site.replaced.set("/sw.js", (await read("/sw.js")).replace('GALLERY = "/photos/"', 'GALLERY = "/photography/"').replace('OLD_GALLERY = "/photography/"', 'OLD_GALLERY = "/photos/"'));
};

const showNewSite = (site: Site): void => {
  for (const path of ["/photography/", "/sitemap.xml", "/sw.js"]) site.replaced.delete(path);
};

test("a visited page works without a connection @desktop", async ({ page, site }) => {
  await visit(page, POST);
  await site.goDown();
  await page.goto(POST);
  await expect(page.locator("h1")).toBeVisible();
  await page.locator(".theme-button").click();
  await expect(page.locator("#theme-menu")).toBeVisible();
});

test("the first visit stores the images that were shown @desktop", async ({ page }) => {
  await visit(page, "/photos/");
  await expect.poll(async () => (await storedFiles(page)).some((file) => file.startsWith("/processed_images/"))).toBe(true);
});

test("large files are not stored @desktop", async ({ page, site }) => {
  await visit(page, "/");
  await page.reload();
  site.replaced.set("/processed_images/large.webp", "x".repeat(300_000));
  site.replaced.set("/processed_images/small.webp", "x");
  await page.evaluate(async () => {
    for (const name of ["large", "small"]) await (await fetch(`/processed_images/${name}.webp`)).text();
  });
  await expect.poll(() => storedFiles(page)).toContain("/processed_images/small.webp");
  expect(await storedFiles(page)).not.toContain("/processed_images/large.webp");
});

test("a stored page of photos moves to its new address @desktop", async ({ page, site }) => {
  await showOldSite(site);
  await visit(page, "/photography/");
  showNewSite(site);
  await page.goto("/uses/");
  await expect.poll(() => storedFiles(page), { timeout: 15_000 }).not.toContain("/photography/");
  await site.goDown();
  await page.goto("/photos/");
  await expect(page.locator("h1")).toHaveText("Photos");
});

test("private photos are never stored, so an ended access stays ended @desktop", async ({ page, site }) => {
  await visit(page, "/");
  await page.reload();
  const path = "/photography/private/list";
  const status = (): Promise<number> => page.evaluate(async (url) => (await fetch(url)).status, path);
  site.replaced.set(path, "encrypted");
  expect(await status()).toBe(200);
  site.replaced.delete(path);
  expect(await status()).toBe(404);
  await page.goto("/uses/");
  await expect.poll(() => storedFiles(page)).toContain("/uses/");
  expect(await storedFiles(page)).not.toContain(path);
});

test("without a connection, a page that was not visited names those that were, and loads once the connection is back @desktop", async ({ page, site }) => {
  await visit(page, "/uses/");
  await expect.poll(() => storedFiles(page)).toContain("/offline/");
  await site.goDown();
  await page.goto(POST);
  await expect(page.locator("h1")).toHaveText("No connection");
  await expect(page).toHaveURL(site.url + POST);
  await expect(page.locator("#stored-pages a")).toHaveText(["Uses"]);
  await page.evaluate(() => { document.title = "before"; });
  await page.locator("#try-again").click();
  await expect(page).toHaveTitle(/^No connection/u);
  await expect(page.locator("#stored-pages a")).toHaveCount(1);
  await site.comeBack();
  await page.evaluate(() => { dispatchEvent(new Event("online")); });
  await expect(page.locator("h1")).toHaveText(/NixOS/u);
});

test("the list of stored pages stays if the visitor stops the missing page from loading @desktop", async ({ page, site }) => {
  await visit(page, "/uses/");
  await expect.poll(() => storedFiles(page)).toContain("/offline/");
  await site.goDown();
  await page.goto(POST);
  await expect(page.locator("h1")).toHaveText("No connection");
  await expect(page.locator("#stored-pages a")).toHaveText(["Uses"]);
  await site.comeBack();
  site.unanswered = POST;
  // By message and from a timer, because Playwright gets no answer from Safari 15.4 once a page starts to load.
  const message = page.waitForEvent("console", { predicate: (entry) => entry.text().startsWith("list: ") });
  await page.evaluate(() => {
    setTimeout(() => {
      dispatchEvent(new Event("online"));
      setTimeout(() => {
        stop();
        console.log(`list: ${document.querySelector("#stored-pages ul")?.textContent ?? ""}`);
      }, 200);
    }, 0);
  });
  expect((await message).text()).toBe("list: Uses");
});

test("a new version of a page shows at once @desktop", async ({ page, site }) => {
  await visit(page, "/uses/");
  site.replaced.set("/uses/", "<!DOCTYPE html><title>New</title><h1>New version</h1>");
  await page.goto("/uses/");
  await expect(page.locator("h1")).toHaveText("New version");
});

test("the next page does not wait for the scripts of the first one @desktop", async ({ page, site }) => {
  await visit(page, "/uses/");
  site.unanswered = "/js/theme-switcher.mjs";
  await page.goto("/favorites/");
  await page.locator(".theme-button").click();
  await expect(page.locator("#theme-menu")).toBeVisible();
});

test("a changed file arrives with the visit after the next @desktop", async ({ page, site }) => {
  await visit(page, "/");
  await page.reload();
  const path = "/fonts/test.txt";
  const read = (): Promise<string> => page.evaluate(async (url) => (await fetch(url)).text(), path);
  site.replaced.set(path, "old");
  expect(await read()).toBe("old");
  await expect.poll(() => storedFiles(page)).toContain(path);
  site.replaced.set(path, "new");
  expect(await read()).toBe("old");
  await expect.poll(read).toBe("new");
});

test("a missing page is not stored @desktop", async ({ page }) => {
  await visit(page, "/");
  await page.goto("/missing/");
  await page.goto("/uses/");
  await expect.poll(() => storedFiles(page)).toContain("/uses/");
  expect(await storedFiles(page)).not.toContain("/missing/");
});

test("search terms are not stored @desktop", async ({ page }) => {
  await visit(page, "/search/?q=secret");
  await page.goto("/search/?q=secret");
  await expect(page.locator("h1")).toBeVisible();
  await expect.poll(() => storedFiles(page)).toContain("/search/");
  expect((await storedFiles(page)).join(" ")).not.toContain("secret");
  expect(await page.evaluate(async () => (await caches.match("/search/"))?.url)).not.toContain("secret");
});

test("only a limited number of files is stored, and the scripts of every page stay @desktop", async ({ page }) => {
  const isShared = (file: string): boolean => file.startsWith("/js/theme-switcher.mjs");
  const addFiles = (count: number, prefix: string): Promise<void> => page.evaluate(async ([length, start]) => {
    const [name = ""] = await caches.keys();
    const cache = await caches.open(name);
    for (let index = 0; index < length; index += 1) await cache.put(`/${start}-${index}`, new Response(""));
  }, [count, prefix] as const);
  await visit(page, "/");
  await addFiles(120, "old");
  await page.goto("/uses/");
  await expect.poll(async () => (await storedFiles(page)).findIndex(isShared)).toBeGreaterThan(100);
  await addFiles(100, "newer");
  await page.goto("/favorites/");
  await expect.poll(() => page.evaluate(async () => (await (await caches.open("site-1")).keys()).length)).toBeLessThanOrEqual(150);
  expect((await storedFiles(page)).some(isShared)).toBe(true);
});

test("the site works when the worker cannot be loaded @desktop", async ({ page, site }) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  site.replaced.set("/sw.js", "not a script");
  await page.goto("/", { waitUntil: "networkidle" });
  await page.locator(".theme-button").click();
  await expect(page.locator("#theme-menu")).toBeVisible();
  expect(errors).toEqual([]);
});

test.describe("as an app", () => {
  test.beforeEach(async ({ page, site }) => {
    site.replaced.set("/version.txt", "1");
    await page.addInitScript(asApp);
  });

  // The version comes last.
  const openApp = async (page: Page, path = "/"): Promise<void> => {
    await page.goto(path);
    await expect.poll(() => storedFiles(page), { timeout: 30_000 }).toContain("/version.txt");
  };
  const photoStatus = (page: Page): Locator => page.locator("#offline-photos [role=status]");
  const photoButton = (page: Page): Locator => page.locator("#offline-photos button");
  const widthOf = (image: Locator): Promise<number> => image.evaluate(({ naturalWidth }: HTMLImageElement) => naturalWidth);

  test("every page works without a connection, also those that were never opened @desktop", async ({ page, site }) => {
    await openApp(page);
    const stored = await storedFiles(page);
    expect(stored).toEqual(expect.arrayContaining(paths.filter((path) => path !== "/404.html")));
    expect(stored).toContain("/fonts/jetbrains-mono.woff2");
    expect(stored.filter((file) => file.startsWith("/photography/private/"))).toEqual([]);
    await site.goDown();
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.goto(POST_WITH_IMAGES);
    const image = page.locator(".post-image img").first();
    await image.scrollIntoViewIfNeeded();
    await expect.poll(() => widthOf(image)).toBeGreaterThan(0);
    await page.goto("/photos/");
    await expect.poll(() => widthOf(page.locator(".gallery img").first())).toBeGreaterThan(0);
    await page.goto("/search/?q=nixos");
    await expect(page.locator(".search-results a").first()).toBeVisible();
    expect(errors).toEqual([]);
  });

  test("the old address of the photos works without a connection, too @desktop", async ({ page, site }) => {
    await openApp(page);
    await site.goDown();
    await page.goto("/photography/?country=Spain#00943");
    await expect(page).toHaveURL(`${site.url}/photos/?country=Spain#00943`);
    await expect(page.locator("#lightbox")).toBeVisible();
  });

  test("photos on the device stay there when their page moves @desktop", async ({ page, site }) => {
    await showOldSite(site);
    await openApp(page, "/app/");
    await photoButton(page).click();
    await expect(photoStatus(page)).toHaveText(/^All/u, { timeout: 30_000 });
    const status = await photoStatus(page).innerText();
    showNewSite(site);
    site.replaced.set("/version.txt", "2");
    // Photos that were deleted could not come back.
    site.unanswered = "/photography/optimized/";
    await page.goto("/");
    await expect.poll(() => page.evaluate(async () => (await caches.match("/version.txt"))?.text()), { timeout: 30_000 }).toBe("2");
    // In another tab, because the coverage only has the functions called on the last page of this one.
    const appPage = await page.context().newPage();
    await appPage.goto("/app/");
    await expect(photoStatus(appPage)).toHaveText(status);
  });

  test("a new version of the site replaces what is stored @desktop", async ({ page, site }) => {
    await openApp(page);
    const [outdated = ""] = (await storedFiles(page)).filter((file) => file.startsWith("/js/install.mjs"));
    site.replaced.set("/app/", "<!DOCTYPE html><title>New</title><h1>New version</h1>");
    site.replaced.set("/version.txt", "2");
    await page.goto("/uses/");
    await expect.poll(() => storedFiles(page), { timeout: 30_000 }).not.toContain(outdated);
    await site.goDown();
    await page.goto("/app/");
    await expect(page.locator("h1")).toHaveText("New version");
  });

  test("a stored page shows when the connection is too slow @desktop", async ({ page, site }) => {
    await openApp(page);
    site.unanswered = "/uses/";
    await page.goto("/uses/");
    await expect(page.locator("h1")).toHaveText("Uses");
  });

  test("all photos stay on the device if the visitor wants it, until they remove them @desktop", async ({ page, site }) => {
    await openApp(page, "/app/");
    await photoButton(page).click();
    await expect(photoStatus(page)).toHaveText(/^All \d+ photos are on this device\.$/u, { timeout: 30_000 });
    await expect(page.locator("#offline-photos progress")).toBeHidden();
    await page.reload();
    await expect(photoStatus(page)).toHaveText(/^All/u);

    await site.goDown();
    await page.goto("/photos/");
    const large = page.locator(".gallery a").first();
    // Large screens ask for a larger one, which is not stored.
    expect(await large.evaluate(async ({ href }: HTMLAnchorElement) => (await createImageBitmap(await (await fetch(href)).blob())).width)).toBe(1600);
    await large.click();
    await expect.poll(() => widthOf(page.locator("#lightbox figure img"))).toBeGreaterThan(0);

    await page.goto("/app/");
    await photoButton(page).click();
    await expect(photoButton(page)).toHaveText("Keep all photos");
    await expect(photoStatus(page)).toHaveText("");
    expect(await page.evaluate(() => caches.has("photos-1"))).toBe(false);
  });

  test("quick second thoughts about the photos count, not the first ones @desktop", async ({ page }) => {
    await openApp(page, "/app/");
    const photoCount = (): Promise<number> => page.evaluate(() => navigator.locks.request("photos-1", async () => (await caches.has("photos-1") ? (await (await caches.open("photos-1")).keys()).length : -1)));
    await photoButton(page).click();
    await photoButton(page).click();
    await expect.poll(photoCount).toBe(-1);
    await photoButton(page).click();
    await expect(photoStatus(page)).toHaveText(/^All/u, { timeout: 30_000 });
    expect(await photoCount()).toBe(Number(/\d+/u.exec(await photoStatus(page).innerText())?.[0]));
  });

  test("browsers without AVIF get photos they can show @desktop", async ({ page, site }) => {
    for (const path of ["/", "/photos/"]) {
      const [, avif = ""] = /(\/processed_images\/\S+) 480w/u.exec(await readFile(`${PUBLIC}${path}index.html`, "utf8")) ?? [];
      site.replaced.set(avif, "not an image");
    }
    await openApp(page);
    const kept = await page.evaluate(async () => (await (await caches.open("kept-1")).keys()).map(({ url }) => url));
    const photos = kept.filter((url) => url.includes("/processed_images/"));
    expect(photos.length).toBeGreaterThan(0);
    expect(photos.filter((url) => !url.endsWith(".webp"))).toEqual([]);
  });

  test("says when photos cannot be loaded, and goes on at the next start @desktop", async ({ page, site }) => {
    await openApp(page, "/app/");
    await site.goDown();
    await photoButton(page).click();
    await expect(photoStatus(page)).toContainText("could not be loaded");
    await site.comeBack();
    await page.goto("/uses/");
    await expect.poll(() => page.evaluate(async () => (await (await caches.open("photos-1")).keys()).length), { timeout: 30_000 }).toBeGreaterThan(100);
  });
});

import { type IncomingMessage, type ServerResponse, createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname } from "node:path";
import type { Page } from "@playwright/test";
import { POST, expect, portOf, test as base } from "../helpers.ts";
import { PUBLIC } from "../site.ts";

interface Site {
  isDown: boolean;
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
    const site: Site = { isDown: false, unanswered: null, replaced: new Map(), url: "" };
    const answer = async ({ url = "", socket }: IncomingMessage, response: ServerResponse): Promise<void> => {
      if (site.isDown) {
        socket.destroy();
        return;
      }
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
    await new Promise<void>((resolve) => { server.listen(0, "localhost", resolve); });
    site.url = `http://localhost:${portOf(server)}`;
    await use(site);
    // Node.js 16 lacks it.
    if ("closeAllConnections" in server) server.closeAllConnections();
    server.close();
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

test("a visited page works without a connection @desktop", async ({ page, site }) => {
  await visit(page, POST);
  site.isDown = true;
  await page.goto(POST);
  await expect(page.locator("h1")).toBeVisible();
  await page.locator(".theme-button").click();
  await expect(page.locator("#theme-menu")).toBeVisible();
});

test("the first visit stores the images that were shown @desktop", async ({ page }) => {
  await visit(page, "/photography/");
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

test("a page that was not visited fails without a connection @desktop", async ({ page, site }) => {
  await visit(page, "/");
  site.isDown = true;
  await expect(page.goto(POST)).rejects.toThrow();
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
  await expect.poll(async () => (await storedFiles(page)).length).toBeLessThanOrEqual(150);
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

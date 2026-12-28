import { POST, POST_WITH_IMAGES, attributeOf, defined, expect, test } from "./helpers.ts";
import { paths } from "./site.ts";

test.skip(() => test.info().project.name !== "chrome-desktop", "the HTML is the same in every browser");

test("header links lead to the sections of the site", async ({ page }) => {
  await page.goto("/");
  const links = await page.locator(".site-header a:visible").evaluateAll((all: HTMLAnchorElement[]) => all.map(({ pathname }) => pathname));
  expect(links).toEqual(["/", "/blog/", "/photos/", "/uses/", "/favorites/", "/search/", "/rss.xml"]);
});

for (const [path, label, current] of [["/", "Home", "page"], ["/blog/", "Blog", "page"], [POST, "Blog", "true"], ["/photos/", "Photos", "page"], ["/uses/", "Uses", "page"], ["/favorites/", "Favorites", "page"], ["/search/", "Search", "page"]] as const) {
  test(`header marks ${label} as current on ${path}`, async ({ page }) => {
    await page.goto(path);
    const link = page.locator(".site-header [aria-current]:visible");
    await expect(link).toHaveCount(1);
    await expect(link).toHaveAttribute("aria-current", current);
    await expect(link).toHaveAttribute("title", new RegExp(`^${label}`, "u"));
  });
}

test("footer has the year, the legal pages and the contact links", async ({ page }) => {
  await page.goto("/");
  const footer = page.locator(".site-footer");
  await expect(footer).toContainText(`© ${new Date().getFullYear()} Thilo Hohlt`);
  const links = await footer.locator("a").evaluateAll((all: HTMLAnchorElement[]) => all.map(({ href }) => href));
  expect(links).toEqual([
    expect.stringContaining("/app/"),
    expect.stringContaining("/browser-support/"),
    expect.stringContaining("/legal-disclosure/"),
    expect.stringContaining("/privacy-policy/"),
    "https://github.com/thohlt/thohlt.github.io",
    expect.stringContaining("https://pagespeed.web.dev/analysis?url="),
    "mailto:contact@thilohohlt.com",
    "https://github.com/thohlt",
  ]);
});

test("year filter is offered only when there is more than one year", async ({ page }) => {
  await page.goto("/photos/");
  const years = await page.locator(".gallery > li").evaluateAll((all) => [...new Set(all.map(({ dataset }) => dataset.year))]);
  await expect(page.locator('[data-filter="year"]')).toBeVisible({ visible: years.length > 1 });
});

test("home page shows the newest post", async ({ page }) => {
  await page.goto("/blog/");
  const newest = await attributeOf(page.locator(".post-summary a").first(), "href");
  await page.goto("/");
  await expect(page.locator(".post-summary")).toHaveCount(1);
  await expect(page.locator(".post-summary a")).toHaveAttribute("href", newest);
});

test("home page links to all posts and all photos, with their number", async ({ page }) => {
  await page.goto("/photos/");
  const count = await page.locator(".gallery a").count();
  await page.goto("/");
  const more = page.locator(".preview-more");
  await expect(more.first()).toHaveAttribute("href", /\/blog\/$/u);
  await expect(more.last()).toHaveAttribute("href", /\/photos\/$/u);
  await expect(more.last()).toHaveText(`All ${count} photos`);
});

test("the old address of the photos leads to the new one and keeps the filter and the photo", async ({ page, request }) => {
  await page.goto("/photography/?country=Spain#00943");
  await expect(page).toHaveURL(/\/photos\/\?country=Spain#00943$/u);
  await expect(page.locator("h1")).toHaveText("Photos");
  const html = await (await request.get("/photography/")).text();
  expect(html).toMatch(/<link rel="canonical" href="https?:\/\/[^"]+\/photos\/">/u);
  expect(html).toContain('<meta http-equiv="refresh" content="0; url=/photos/">');
});

test("blog lists every post once, newest first, across its pages", async ({ page }) => {
  await page.goto("/blog/");
  const posts: { url: string; date: string }[] = [];
  for (;;) {
    const links = await page.locator(".post-summary h2 a").evaluateAll((all: HTMLAnchorElement[]) => all.map(({ pathname }) => pathname));
    const dates = await page.locator(".post-summary time").evaluateAll((all: HTMLTimeElement[]) => all.map(({ dateTime }) => dateTime));
    expect(dates).toHaveLength(links.length);
    posts.push(...links.map((url, index) => ({ url, date: defined(dates[index]) })));
    const next = page.locator('.paginator [rel="next"]');
    if (await next.count() === 0) break;
    const current = Number(await page.locator('.paginator [aria-current="page"]').textContent());
    await next.click();
    await expect(page.locator('.paginator [aria-current="page"]')).toHaveText(String(current + 1));
  }
  expect(new Set(posts.map(({ url }) => url)).size).toBe(posts.length);
  const dates = posts.map(({ date }) => date);
  expect(dates).toEqual(dates.toSorted().toReversed());

  const published = [...(await (await page.request.get("/sitemap.xml")).text()).matchAll(/<loc>[^<]*(\/blog\/(?!page\/)[^<]+)<\/loc>/gu)].map(([, url]) => defined(url));
  expect(new Set(posts.map(({ url }) => url))).toEqual(new Set(published));
});

test("post shows date and reading time", async ({ page }) => {
  await page.goto(POST);
  await expect(page.locator(".post-meta")).toHaveText(/^January 0?4, 2025 · \d+ min read$/u);
});

test("post links to the older and the newer post", async ({ page }) => {
  await page.goto("/blog/custom-email-domain/");
  const [older, newer] = [page.locator('.post-nav [rel="prev"]'), page.locator('.post-nav [rel="next"]')];
  await expect(older).toContainText("Older post");
  await expect(newer).toContainText("Newer post");
  await older.click();
  await page.locator('.post-nav [rel="next"]').click();
  await expect(page).toHaveURL(/\/custom-email-domain\/$/u);
});

test("images of posts open full size without JavaScript and reserve their space", async ({ page, request }) => {
  await page.goto(POST_WITH_IMAGES);
  const images = await page.locator(".post-image").evaluateAll((links: HTMLAnchorElement[]) => links.map((link) => {
    const image = link.querySelector("img");
    return { url: link.href, alt: image?.alt, width: image?.getAttribute("width"), height: image?.getAttribute("height") };
  }));
  expect(images.length).toBeGreaterThan(0);
  for (const { url, alt, width, height } of images) {
    expect(alt).toBeTruthy();
    expect(Number(width) * Number(height)).toBeGreaterThan(0);
    expect((await (await request.get(url)).body()).toString("latin1", 8, 12)).toBe("WEBP");
  }
});

test("lines under the titles vary from page to page", async ({ page }) => {
  const seen = new Set();
  for (const path of paths) {
    await page.goto(path);
    seen.add(await page.locator(".title-line path").getAttribute("d"));
  }
  expect(seen.size).toBeGreaterThanOrEqual(6);
});

test("strokes of the header are drawn one after the other", async ({ page }) => {
  for (const path of paths) {
    await page.goto(path);
    const starts = await page.locator(".page-header :is(.title-line, .doodle path)").evaluateAll((strokes) => strokes.map((stroke) => Number.parseFloat(getComputedStyle(stroke).animationDelay)));
    expect(starts, path).toEqual([...new Set(starts)].toSorted((a, b) => a - b));
  }
});

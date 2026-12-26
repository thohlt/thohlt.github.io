import { POST, POST_WITH_IMAGES, box, expect, skipWhereResizingHangs, styleOf, test } from "../helpers.mjs";

const copyButton = (page) => page.locator(".copy-button").first();
const copyStatus = (page) => page.locator(".copy-status");

test("list shows every post once, newest first, across its pages", async ({ page }) => {
  await page.goto("/blog/");
  const posts = [];
  for (;;) {
    posts.push(...await page.locator(".post-summary").evaluateAll((all) => all.map((post) => ({
      url: post.querySelector("h2 a").pathname, date: post.querySelector("time").dateTime,
    }))));
    const next = page.locator('.paginator [rel="next"]');
    if (!(await next.count())) break;
    const current = Number(await page.locator('.paginator [aria-current="page"]').textContent());
    await next.click();
    await expect(page.locator('.paginator [aria-current="page"]')).toHaveText(String(current + 1));
  }
  expect(new Set(posts.map(({ url }) => url)).size).toBe(posts.length);
  const dates = posts.map(({ date }) => date);
  expect(dates).toEqual([...dates].sort().reverse());

  const published = [...(await (await page.request.get("/sitemap.xml")).text()).matchAll(/<loc>[^<]*(\/blog\/(?!page\/)[^<]+)<\/loc>/g)].map(([, url]) => url);
  expect(posts.map(({ url }) => url).sort()).toEqual(published.sort());
});

test("shows date and reading time", async ({ page }) => {
  await page.goto(POST);
  await expect(page.locator(".post-meta")).toHaveText(/^January 0?4, 2025 · \d+ min read$/);
});

test("links to the older and the newer post", async ({ page }) => {
  await page.goto("/blog/custom-email-domain/");
  const [older, newer] = [page.locator('.post-nav [rel="prev"]'), page.locator('.post-nav [rel="next"]')];
  await expect(older).toContainText("Older post");
  await expect(newer).toContainText("Newer post");
  await older.click();
  await page.locator('.post-nav [rel="next"]').click();
  await expect(page).toHaveURL(/\/custom-email-domain\/$/);
});

test.describe("copy button", () => {
  test("copies the code and says so for a moment", async ({ page, context, browserName }) => {
    test.skip(browserName !== "chromium", "reading the clipboard needs Chromium");
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    await page.goto(POST);
    const code = await page.locator("pre code").first().textContent();
    await copyButton(page).click();
    await expect(copyStatus(page)).toHaveText("Copied");
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(code.trimEnd());
    await expect(copyStatus(page)).toHaveText("");
    await expect(copyButton(page)).toHaveAttribute("title", "Copy code");
  });

  test("says when copying fails", async ({ page }) => {
    await page.addInitScript(() => Object.defineProperty(navigator, "clipboard", { value: { writeText: () => Promise.reject(new Error("denied")) } }));
    await page.goto(POST);
    await copyButton(page).click();
    await expect(copyStatus(page)).toHaveText("Copy failed");
  });
});

test("only code that is too wide can be focused to scroll it, also after turning the phone", async ({ page, browser, browserName, isMobile }) => {
  skipWhereResizingHangs({ browser, browserName, isMobile });
  const misjudged = () => page.locator(".prose pre").evaluateAll((all) => all.filter((pre) => (pre.scrollWidth > pre.clientWidth) !== pre.hasAttribute("tabindex")).length);
  const focusable = page.locator(".prose pre[tabindex]");
  await page.setViewportSize({ width: 1440, height: 700 });
  await page.goto(POST);
  await expect.poll(misjudged).toBe(0);
  const onDesktop = await focusable.count();
  await page.setViewportSize({ width: 320, height: 700 });
  await expect.poll(misjudged).toBe(0);
  expect(await focusable.count()).toBeGreaterThan(onDesktop);
});

test("a heading lights up when jumped to, also the second time", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 800 });
  await page.goto(POST);
  const link = page.locator(".toc a").nth(1);
  const heading = page.locator(`[id="${(await link.getAttribute("href")).slice(1)}"]`);
  await link.click();
  const isLit = () => heading.evaluate((element) => element.getAnimations().length > 0);
  await expect.poll(isLit).toBe(true);
  await expect.poll(isLit).toBe(false);
  await link.click();
  await expect.poll(isLit, { intervals: [50] }).toBe(true);
});

test("images open full size without JavaScript and reserve their space", async ({ page, request }) => {
  await page.goto(POST_WITH_IMAGES);
  const images = await page.locator(".post-image").evaluateAll((links) => links.map((link) => {
    const image = link.querySelector("img");
    return { url: link.href, alt: image.alt, width: image.getAttribute("width"), height: image.getAttribute("height") };
  }));
  expect(images.length).toBeGreaterThan(0);
  for (const { url, alt, width, height } of images) {
    expect(alt).not.toBe("");
    expect(Number(width) * Number(height)).toBeGreaterThan(0);
    expect((await (await request.get(url)).body()).toString("latin1", 8, 12)).toBe("WEBP");
  }
});

test("external links have an icon", async ({ page }) => {
  await page.goto(POST);
  const link = page.locator('.prose a[rel~="external"]').first();
  expect(await styleOf(link, "mask-image", "::after") || await styleOf(link, "-webkit-mask-image", "::after")).toContain("svg");
  expect(parseFloat(await styleOf(link, "padding-inline-end", "::after"))).toBeGreaterThan(0);
  const unmarked = await page.locator(".prose a").evaluateAll((all) => all.filter((link) => link.origin !== location.origin && !link.relList.contains("external")).length);
  expect(unmarked).toBe(0);
});

test("page title fits above its lines on a phone", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 700 });
  await page.goto(POST);
  const [title, header] = [await box(page.locator("h1")), await box(page.locator(".page-header"))];
  expect(title.right).toBeLessThanOrEqual(header.right);
});

test("pen strokes stay visible in high contrast mode", async ({ page }) => {
  await page.emulateMedia({ forcedColors: "active" });
  await page.goto(POST_WITH_IMAGES);
  test.skip(!(await page.evaluate(() => matchMedia("(forced-colors: active)").matches)), "this test browser has no high contrast mode");
  const bar = await styleOf(page.locator("blockquote").first(), "background-color", "::before");
  expect(bar).not.toBe(await styleOf(page.locator("body"), "background-color"));
});

import { defined, expect, nextFrame, recordProblems, test } from "./helpers.ts";
import { paths } from "./site.ts";

for (const path of paths) {
  test(`${path} loads without errors or warnings, fits the screen and contacts no other site`, async ({ page, context }) => {
    const problems = recordProblems(page);
    page.on("response", (response) => response.status() >= 400 && problems.push(`${response.status()} ${response.url()}`));
    const otherSites: string[] = [];
    page.on("request", (request) => {
      const { origin, protocol } = new URL(request.url());
      if (protocol.startsWith("http") && origin !== new URL(page.url()).origin && page.url() !== "about:blank") otherSites.push(origin);
    });

    await page.goto(path);
    await expect(page.locator("h1")).toBeVisible();
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow, "horizontal overflow in px").toBeLessThanOrEqual(0);
    expect(problems).toEqual([]);
    expect(otherSites).toEqual([]);
    expect(await context.cookies()).toEqual([]);
    expect(await page.evaluate(() => localStorage.length)).toBe(0);
  });
}

for (const path of [...paths, "/original-frame/"]) {
  test(`${path} runs no script that someone slipped into it @desktop`, async ({ page }) => {
    await page.goto(path);
    const body = page.locator("body");
    await body.evaluate((element) => {
      const script = document.createElement("script");
      script.textContent = 'document.body.dataset.injected = "script";';
      const button = document.createElement("button");
      button.setAttribute("onclick", 'document.body.dataset.injected = "attribute";');
      element.append(script, button);
      button.click();
    });
    await expect(body).not.toHaveAttribute("data-injected", /./u);
  });
}

// Without the basic file, or with a character that is not in it, a page would load a second file for its text.
for (const path of paths) {
  test(`${path} needs only the basic font files @desktop`, async ({ page }) => {
    const fonts: string[] = [];
    page.on("request", (request) => request.url().endsWith(".woff2") && fonts.push(new URL(request.url()).pathname));
    await page.goto(path);
    await page.evaluate(async () => { await document.fonts.ready; });
    expect(fonts).toContain("/fonts/atkinson-hyperlegible-next-basic.woff2");
    expect(fonts.filter((font) => font.includes("-more"))).toEqual([]);
  });
}

test("accented letters outside the basic font file still have the font of the site @desktop", async ({ page }) => {
  await page.goto("/");
  const loaded = page.waitForResponse(/atkinson-hyperlegible-next-more\.woff2$/u);
  await page.locator("h1").evaluate((heading) => { heading.textContent = "Çalışkan Ångström"; });
  expect((await loaded).status()).toBe(200);
});

test("fade between two pages reports no error when the browser skips it", async ({ page }) => {
  await page.addInitScript(() => {
    // After the listener of the site, as when the browser itself skips it.
    new MutationObserver((_changes, observer) => {
      if (!document.querySelector("body")) return;
      observer.disconnect();
      addEventListener("pageswap", ({ viewTransition }) => { viewTransition?.skipTransition(); });
    }).observe(document, { childList: true, subtree: true });
  });
  const problems = recordProblems(page);
  await page.goto("/");
  for (const path of ["/uses/", "/favorites/", "/uses/"]) {
    await page.locator(`.site-header a[href="${path}"]`).click();
    await expect(page).toHaveURL(path);
    await nextFrame(page);
  }
  expect(problems).toEqual([]);
});

test("site works from another address, such as a tunnel to a local server", async ({ page, baseURL }) => {
  const address = defined(baseURL);
  test.skip(!address.includes("localhost"), "needs a second address of the same server");
  const tunnel = address.replace("localhost", "127.0.0.1");
  const elsewhere: string[] = [];
  page.on("request", (request) => request.url().startsWith("http") && !request.url().startsWith(tunnel) && elsewhere.push(request.url()));
  await page.goto(`${tunnel}/`);
  await page.locator('.site-header a[href$="/photos/"]').click();
  await expect(page).toHaveURL(`${tunnel}/photos/`);
  const photo = page.locator(".gallery img").first();
  await expect.poll(() => photo.evaluate(({ naturalWidth }: HTMLImageElement) => naturalWidth)).toBeGreaterThan(0);
  await page.locator(".gallery a").first().click();
  await expect(page.locator("#lightbox")).toBeVisible();

  await page.goto(`${tunnel}/search/?q=nixos`);
  await page.locator(".search-results a").first().click();
  await expect(page).toHaveURL(/^http:\/\/127\.0\.0\.1:\d+\/blog\//u);
  expect(elsewhere).toEqual([]);
});

test("footer of the search stays below the fold while results load", async ({ page }) => {
  await page.route("**/search_index*", () => undefined);
  await page.goto("/search/?q=email", { waitUntil: "domcontentloaded" });
  const top = await page.locator(".site-footer").evaluate((footer) => footer.getBoundingClientRect().top);
  expect(top).toBeGreaterThanOrEqual(await page.evaluate(() => innerHeight));
});

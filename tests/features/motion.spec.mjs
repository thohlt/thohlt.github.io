import { POST, POST_WITH_IMAGES, box, expect, test } from "../helpers.mjs";

const GALLERY = "/photography/";

// Everything else makes the browser lay out or paint the page again for every frame.
const CHEAP = ["transform", "opacity", "display", "overlay", "contentVisibility"];

const title = (page) => page.locator(".typewriter");
const photo = (page) => page.locator("#lightbox figure img");

const animatedProperties = (page) => page.evaluate(() => {
  const isRunning = ({ timeline, playState }) => timeline === document.timeline && playState !== "finished";
  const keyframes = document.getAnimations().filter(isRunning).flatMap(({ effect }) => effect.getKeyframes());
  const meta = ["offset", "computedOffset", "easing", "composite"];
  return [...new Set(keyframes.flatMap((keyframe) => Object.keys(keyframe).filter((key) => !meta.includes(key))))];
});

const recordAnimations = (page) => page.addInitScript(() => {
  window.photoMoves = [];
  const { animate } = Element.prototype;
  Element.prototype.animate = function record(...options) {
    const animation = animate.apply(this, options);
    animation.pause();
    window.photoMoves.push(animation);
    return animation;
  };
});

const canFadeDialogs = (page) => page.evaluate(() => CSS.supports("transition-behavior", "allow-discrete"));
const canCloseWithFade = (page) => page.evaluate(() => CSS.supports("overlay", "auto"));

const expectOnThumbnail = async (page, index) => {
  const [moved, thumbnail] = [await box(photo(page)), await box(page.locator(".gallery a img").nth(index))];
  for (const side of ["left", "top", "width"]) expect(Math.abs(moved[side] - thumbnail[side])).toBeLessThanOrEqual(2);
};

test("title of the home page is typed letter by letter", async ({ page, browser, browserName }) => {
  test.skip(browserName === "webkit" && browser.version().startsWith("15."), "Safari 15 does not tell the style of an animated pseudo-element");
  await page.goto("/");
  await page.evaluate(() => document.fonts.ready);
  const { stops, letters } = await title(page).evaluate((element) => {
    const [animation] = document.getAnimations().filter(({ animationName }) => animationName === "typewriter");
    animation.pause();
    const { delay, duration } = animation.effect.getTiming();
    const coverStops = new Set();
    for (let time = 0; time < duration; time += 10) {
      animation.currentTime = delay + time;
      coverStops.add(new DOMMatrix(getComputedStyle(element, "::after").transform).m41);
    }

    const range = document.createRange();
    range.setStart(element.firstChild, 0);
    const letterEnds = [...element.textContent].map((_, index) => {
      range.setEnd(element.firstChild, index + 1);
      return range.getBoundingClientRect().right - element.getBoundingClientRect().left;
    });
    return { stops: [...coverStops], letters: [0, ...letterEnds] };
  });
  expect(stops).toHaveLength(letters.length);
  for (const [index, end] of letters.entries()) expect(Math.abs(stops[index] - end)).toBeLessThan(2);
});

test("title of the home page is complete for screen readers from the start and uncovered at the end", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator("h1")).toHaveText("Thilo Hohlt");
  await page.evaluate(() => document.getAnimations().find(({ animationName }) => animationName === "typewriter")?.finish());
  expect(await title(page).evaluate((element) => getComputedStyle(element, "::after").opacity)).toBe("0");
});

test("title waits with typing while the browser prepares the page in the background", async ({ page }) => {
  await page.addInitScript(() => Object.defineProperty(document, "prerendering", { value: true }));
  await page.goto("/");
  const state = () => title(page).evaluate((element) => getComputedStyle(element, "::after").animationPlayState);
  expect(await state()).toBe("paused");
  await page.evaluate(() => document.dispatchEvent(new Event("prerenderingchange")));
  expect(await state()).toBe("running");
});

test("photo grows from its thumbnail and shrinks back to it", async ({ page }) => {
  await recordAnimations(page);
  await page.goto(GALLERY);
  test.skip(!(await canFadeDialogs(page)), "opens without animation in this browser");
  await page.locator(".gallery a").first().click();
  await expect.poll(() => page.evaluate(() => window.photoMoves.length)).toBe(1);
  await expectOnThumbnail(page, 0);

  await page.evaluate(() => window.photoMoves[0].finish());
  test.skip(!(await canCloseWithFade(page)), "closes without animation in this browser");
  // Stretched, so the closing viewer is still there to be measured.
  await page.addStyleTag({ content: ".lightbox { transition-duration: 60s !important }" });
  await page.keyboard.press("Escape");
  await expect.poll(() => page.evaluate(() => window.photoMoves.length)).toBe(2);
  await page.evaluate(() => { window.photoMoves[1].currentTime = 59_999; });
  await expectOnThumbnail(page, 0);
});

test("photo closed before it is loaded still shrinks to its thumbnail", async ({ page }) => {
  let sendLarge;
  const isClosed = new Promise((resolve) => { sendLarge = resolve; });
  await page.route("**/photography/optimized/**", async (route) => {
    await isClosed;
    await route.continue().catch(() => {});
  });
  await page.goto(GALLERY);
  test.skip(!(await canCloseWithFade(page)), "closes without animation in this browser");
  await page.addStyleTag({ content: ".lightbox { transition-duration: 60s !important }" });
  await page.locator(".gallery a").first().click();
  await expect(page.locator("#lightbox")).toBeVisible();
  const thumbnail = await photo(page).getAttribute("src");
  await page.keyboard.press("Escape");
  await expect(page.locator("#lightbox[open]")).toHaveCount(0);

  const large = await page.locator(".gallery a").first().evaluate(({ href }) => href);
  const loaded = page.waitForResponse(large);
  sendLarge();
  await (await loaded).finished();
  await page.evaluate((src) => Object.assign(new Image(), { src }).decode(), large);
  await expect(photo(page)).toHaveAttribute("src", thumbnail);
});

test("image zoomed while it opens stays on the screen", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 800 });
  await recordAnimations(page);
  await page.goto(POST_WITH_IMAGES);
  await page.locator(".post-image").first().click();
  await expect(page.locator("#lightbox")).toBeVisible();
  await page.locator(".lightbox-zoom").evaluate((button) => button.click());
  const { top, bottom } = await box(photo(page));
  expect(top).toBeLessThan(800);
  expect(bottom).toBeGreaterThan(0);
  expect(await photo(page).evaluate((image) => image.getAnimations().length)).toBe(0);
});

test("linked photo is there at once", async ({ page }) => {
  await page.goto(GALLERY);
  const id = await page.locator(".gallery a").nth(3).getAttribute("id");
  await recordAnimations(page);
  await page.addInitScript(() => {
    window.fades = [];
    addEventListener("transitionrun", ({ target, propertyName }) => {
      if (target.closest(".lightbox")) window.fades.push(propertyName);
    }, true);
  });
  await page.goto(`${GALLERY}?linked#${id}`);
  await expect(page.locator("#lightbox")).toBeVisible();
  await expect(page.locator("html[data-opening-photo]")).toHaveCount(0);
  expect(await page.evaluate(() => [...window.fades, ...window.photoMoves])).toEqual([]);
});

test("table of contents slides out from under its bar", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 700 });
  await page.goto(POST);
  const canSlide = await page.evaluate(() => CSS.supports("selector(::details-content)") && CSS.supports("transition-behavior", "allow-discrete"));
  test.skip(!canSlide, "opens without animation in this browser");
  await page.addStyleTag({ content: ".toc details > ul { transition-duration: 60s !important }" });
  await page.locator(".toc summary").click();
  await expect(page.locator(".toc details[open]")).toHaveCount(1);
  const [list, bar] = [await box(page.locator(".toc details > ul")), await box(page.locator(".toc summary"))];
  expect(list.top).toBeLessThan(bar.top);
  await page.evaluate(() => document.getAnimations().forEach((animation) => animation.effect.target.matches(".toc *") && animation.finish()));
  expect((await box(page.locator(".toc details > ul"))).top).toBeGreaterThanOrEqual(bar.bottom - 1);
});

test("pages fade into each other", async ({ page }) => {
  await page.addInitScript(() => addEventListener("pagereveal", ({ viewTransition }) => { window.hasFade = Boolean(viewTransition); }));
  await page.goto("/uses/");
  test.skip(!(await page.evaluate(() => "CSSViewTransitionRule" in window)), "changes pages without a fade in this browser");
  await page.locator('.site-header a[href$="/favorites/"]').click();
  await expect(page).toHaveURL(/\/favorites\/$/);
  await expect.poll(() => page.evaluate(() => window.hasFade)).toBe(true);
});

const actions = {
  "home page": ["/", async () => {}],
  "theme menu": ["/uses/", (page) => page.locator(".theme-button").click()],
  "table of contents": [POST, (page) => page.locator(".toc summary").click()],
  "photo viewer": [GALLERY, async (page) => {
    await page.locator(".gallery a").first().click();
    await expect(page.locator("#lightbox")).toBeVisible();
  }],
};

const recordShifts = (page) => page.evaluate(() => {
  window.shifts = 0;
  if (!window.PerformanceObserver.supportedEntryTypes.includes("layout-shift")) return;
  new PerformanceObserver((list) => {
    for (const { value } of list.getEntries()) window.shifts += value;
  }).observe({ type: "layout-shift" });
});

for (const [name, [path, act]] of Object.entries(actions)) {
  test(`${name} only animates what is cheap, and moves nothing else`, async ({ page }) => {
    await page.goto(path);
    // Test browsers hide the scrollbar, but still keep its space free.
    await page.addStyleTag({ content: "html { scrollbar-gutter: auto !important }" });
    await page.evaluate(() => document.fonts.ready);
    await recordShifts(page);
    await act(page);
    for (const property of await animatedProperties(page)) expect(CHEAP).toContain(property);
    await expect.poll(() => animatedProperties(page)).toEqual([]);
    await page.keyboard.press("Escape");
    await expect.poll(() => animatedProperties(page)).toEqual([]);
    expect(await page.evaluate(() => window.shifts)).toBe(0);
  });

  test(`${name} stands still with reduced motion`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto(path);
    await act(page);
    expect(await animatedProperties(page)).toEqual([]);
  });
}

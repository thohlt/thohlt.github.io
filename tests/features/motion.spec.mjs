import { POST, POST_WITH_IMAGES, animationsDone, box, expect, test } from "../helpers.mjs";

const GALLERY = "/photography/";

// Everything else makes the browser lay out or paint large parts of the page again for every frame.
const CHEAP = ["transform", "opacity", "display", "overlay", "contentVisibility"];
const CHEAP_IF_SMALL = ["strokeDasharray", "strokeDashoffset", "backgroundColor", "textDecorationColor", "borderTopColor", "borderRightColor", "borderBottomColor", "borderLeftColor"];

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

test("title and drawing wait while the browser prepares the page in the background", async ({ page }) => {
  await page.addInitScript(() => Object.defineProperty(document, "prerendering", { value: true }));
  await page.goto("/");
  const states = () => title(page).evaluate((element) => [
    getComputedStyle(element, "::after").animationPlayState,
    getComputedStyle(document.querySelector(".doodle path")).animationPlayState,
  ]);
  expect(await states()).toEqual(["paused", "paused"]);
  await page.evaluate(() => document.dispatchEvent(new Event("prerenderingchange")));
  expect(await states()).toEqual(["running", "running"]);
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
});

test("image grows from its old size when zoomed", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 800 });
  await page.goto(POST_WITH_IMAGES);
  test.skip(!(await canFadeDialogs(page)), "zooms without animation in this browser");
  await page.locator(".post-image").first().click();
  await expect(photo(page)).toHaveAttribute("src", await page.locator(".post-image").first().evaluate(({ href }) => href));
  await animationsDone(page);
  const fitted = await box(photo(page));
  await page.addStyleTag({ content: ".lightbox { transition-duration: 60s !important }" });
  await page.locator(".lightbox-zoom").click();
  const start = await box(photo(page));
  expect(start.width / fitted.width).toBeCloseTo(1, 1);
  expect(Math.abs(start.top - fitted.top)).toBeLessThan(20);
  await page.evaluate(() => document.getAnimations().forEach((animation) => animation.effect.target.matches("#lightbox img") && animation.finish()));
  expect((await box(photo(page))).width).toBeGreaterThan(fitted.width * 1.1);
});

test("large image waits until the zoom has ended", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 800 });
  await page.goto(POST_WITH_IMAGES);
  test.skip(!(await canFadeDialogs(page)), "zooms without animation in this browser");
  const link = page.locator(".post-image").first();
  const large = await link.evaluate(({ href }) => href);
  let release;
  const released = new Promise((resolve) => { release = resolve; });
  await page.route(large, async (route) => {
    await released;
    await route.continue();
  });
  await link.click();
  await expect(photo(page)).toBeVisible();
  await animationsDone(page);
  await page.addStyleTag({ content: ".lightbox { transition-duration: 60s !important }" });
  await page.locator(".lightbox-zoom").click();
  release();
  await page.evaluate((src) => Object.assign(new Image(), { src }).decode(), large);
  await expect(photo(page)).not.toHaveAttribute("src", large);
  await photo(page).evaluate((image) => image.getAnimations().forEach((animation) => animation.finish()));
  await expect(photo(page)).toHaveAttribute("src", large);
});

for (const [name, path, selector] of [["recent photo", "/", ".recent-photos a"], ["link to the next post", POST, ".post-nav a"]]) {
  test(`${name} does not flicker under a pointer at its edge`, async ({ page, hasTouch }) => {
    test.skip(hasTouch, "needs a pointer that hovers");
    await page.setViewportSize({ width: 1200, height: 900 });
    await page.goto(path);
    const link = page.locator(selector).first();
    await link.scrollIntoViewIfNeeded();
    const { top, bottom, left, right } = await box(link);
    for (const [x, y] of [[left + 1, (top + bottom) / 2], [right - 1, (top + bottom) / 2]]) {
      await page.mouse.move(0, 0);
      await page.mouse.move(x, y);
      await link.evaluate((element) => {
        window.exits = 0;
        element.addEventListener("mouseleave", () => { window.exits += 1; });
      });
      await animationsDone(page);
      expect(await page.evaluate(() => window.exits)).toBe(0);
    }
  });
}

test("page fades to the other theme, but switches at once with reduced motion", async ({ page }) => {
  await page.addInitScript(() => {
    window.fades = 0;
    if (!document.startViewTransition) return;
    const { startViewTransition } = Document.prototype;
    document.startViewTransition = function count(...options) {
      window.fades += 1;
      return startViewTransition.apply(this, options);
    };
  });
  const chooseDark = async () => {
    await page.goto("/uses/");
    await page.locator(".theme-button").click();
    await page.locator('[data-theme-choice="dark"]').click();
    await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
    await expect(page.locator(".theme-button")).toBeFocused();
    return page.evaluate(() => window.fades);
  };
  const canFade = await page.goto("/uses/").then(() => page.evaluate(() => "startViewTransition" in document));
  expect(await chooseDark()).toBe(canFade ? 1 : 0);
  await page.emulateMedia({ reducedMotion: "reduce" });
  expect(await chooseDark()).toBe(0);
});

test("icons shrink while pressed, but not for paging", async ({ page }) => {
  await page.setViewportSize({ width: 1200, height: 800 });
  const pressed = async (button) => {
    await button.hover();
    await page.mouse.down();
    await animationsDone(page);
    const transform = await button.locator(".icon:visible").evaluate((icon) => getComputedStyle(icon).transform);
    await page.mouse.move(0, 0);
    await page.mouse.up();
    return transform;
  };
  await page.goto(GALLERY);
  expect(await pressed(page.locator(".theme-button"))).toBe("matrix(0.8, 0, 0, 0.8, 0, 0)");
  await page.locator(".gallery a").first().click();
  await animationsDone(page);
  expect(await pressed(page.locator(".lightbox-next"))).toBe("none");
});

test("recent photos lie askew and straighten under the pointer", async ({ page, hasTouch }) => {
  test.skip(hasTouch, "needs a pointer that hovers");
  await page.goto("/");
  const print = page.locator(".recent-photos img").first();
  await expect(print).not.toHaveCSS("transform", "none");
  await print.hover();
  await expect(print).toHaveCSS("transform", "none");
});

test("linked photo is there at once", async ({ page }) => {
  await page.goto(GALLERY);
  const id = await page.locator(".gallery a").nth(3).getAttribute("id");
  await recordAnimations(page);
  await page.addInitScript(() => {
    window.fades = [];
    addEventListener("transitionrun", ({ target, propertyName }) => {
      // Chrome 141 rests the pointer on the close button at the top left.
      if (target.closest(".lightbox") && !target.matches(":hover")) window.fades.push(propertyName);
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
    for (const property of await animatedProperties(page)) expect([...CHEAP, ...CHEAP_IF_SMALL]).toContain(property);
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

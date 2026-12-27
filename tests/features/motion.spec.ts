import type { Locator, Page } from "@playwright/test";
import { POST, POST_WITH_IMAGES, animationsDone, box, deviceFor, expect, largeFiles, styleOf, test } from "../helpers.ts";

interface Point {
  x: number;
  y: number;
}

const GALLERY = "/photography/";

// Everything else makes the browser lay out or paint large parts of the page again for every frame.
const CHEAP = ["transform", "opacity", "display", "overlay", "contentVisibility"];
const CHEAP_IF_SMALL = ["--tilt", "--size", "--waiting", "clipPath", "strokeDasharray", "strokeDashoffset", "backgroundColor", "textDecorationColor", "borderTopColor", "borderRightColor", "borderBottomColor", "borderLeftColor"];

const photo = (page: Page) => page.locator("#lightbox figure img:first-child");

const animatedProperties = (page: Page) => page.evaluate(() => {
  const isRunning = ({ timeline, playState }: Animation) => timeline === document.timeline && playState !== "finished";
  const keyframes = document.getAnimations().filter(isRunning).flatMap(({ effect }) => (effect as KeyframeEffect).getKeyframes());
  const meta = ["offset", "computedOffset", "easing", "composite"];
  return [...new Set(keyframes.flatMap((keyframe) => Object.keys(keyframe).filter((key) => !meta.includes(key))))];
});

const recordAnimations = (page: Page) => page.addInitScript(() => {
  window.photoMoves = [];
  const { animate } = Element.prototype;
  Element.prototype.animate = function record(...options) {
    const animation = animate.apply(this, options);
    animation.pause();
    window.photoMoves.push(animation);
    return animation;
  };
});

// How far the middle of a photo is from the middle of the viewer.
const centerOf = (image: Locator) => image.evaluate((element) => {
  const { left, width } = element.getBoundingClientRect();
  return left + width / 2 - element.closest("dialog")!.clientWidth / 2;
});

const move = (page: Page, index: number) => page.evaluate((at) => window.photoMoves[at]!.finish(), index);

// The middle, because entries can change their size and straighten.
const middleOf = async (locator: Locator) => {
  const { left, top, width, height } = await box(locator);
  return { x: left + width / 2, y: top + height / 2 };
};
const distance = (from: Point, to: Point) => Math.hypot(from.x - to.x, from.y - to.y);

const expectOnThumbnail = async (page: Page, index: number) => {
  const thumbnail = page.locator(".gallery a img").nth(index);
  expect(distance(await middleOf(photo(page)), await middleOf(thumbnail))).toBeLessThan(3);
  expect((await box(photo(page))).width / (await box(thumbnail)).width).toBeCloseTo(1, 1);
};

test("drawings wait while the browser prepares the page in the background", async ({ page }) => {
  await page.addInitScript(() => Object.defineProperty(document, "prerendering", { value: true }));
  await page.goto("/uses/");
  const states = () => page.evaluate(() => [".title-line", ".doodle path", ".sketch path"].map((path) => getComputedStyle(document.querySelector(path)!).animationPlayState.split(", ")[0]));
  expect(await states()).toEqual(["paused", "paused", "paused"]);
  await page.evaluate(() => document.dispatchEvent(new Event("prerenderingchange")));
  expect(await states()).toEqual(["running", "running", "running"]);
});

test("photo grows from its thumbnail and shrinks back to it", async ({ page }) => {
  await recordAnimations(page);
  await page.goto(GALLERY);
  await page.locator(".gallery a").first().click();
  await expect.poll(() => page.evaluate(() => window.photoMoves.length)).toBe(1);
  await expectOnThumbnail(page, 0);

  await move(page, 0);
  await page.keyboard.press("Escape");
  await expect.poll(() => page.evaluate(() => window.photoMoves.length)).toBe(2);
  await page.evaluate(() => { window.photoMoves[1]!.currentTime = Number(window.photoMoves[1]!.effect!.getTiming().duration) - 0.01; });
  await expectOnThumbnail(page, 0);
  await expect(page.locator("#lightbox")).toBeVisible();
  await move(page, 1);
  await expect(page.locator("#lightbox")).toBeHidden();
});

test("page behind the viewer comes back while the photo shrinks", async ({ page }) => {
  await page.goto(GALLERY);
  await page.locator(".gallery a").first().click();
  await expect(page.locator("#lightbox")).toBeVisible();
  await animationsDone(page);
  await page.addStyleTag({ content: ".lightbox, .lightbox * { transition-duration: 60s !important }" });
  await page.keyboard.press("Escape");
  await expect(page.locator("#lightbox[data-closing]")).toBeVisible();
  const closeButton = page.locator(".lightbox-close");
  expect(await closeButton.evaluate((button) => button.getAnimations().length)).toBe(1);
  await closeButton.evaluate((button) => button.getAnimations().forEach((animation) => animation.finish()));
  await expect(closeButton).toHaveCSS("opacity", "0");
});

test("photo closed before it is loaded still shrinks to its thumbnail", async ({ page }) => {
  let sendLarge!: () => void;
  const isClosed = new Promise<void>((resolve) => { sendLarge = resolve; });
  await page.goto(GALLERY);
  const files = await largeFiles(page.locator(".gallery a").first());
  await page.route((url) => files.includes(url.href), async (route) => {
    await isClosed;
    await route.continue().catch(() => {});
  });
  await page.addStyleTag({ content: ".lightbox { transition-duration: 60s !important }" });
  await page.locator(".gallery a").first().click();
  await expect(page.locator("#lightbox")).toBeVisible();
  const thumbnail = await photo(page).getAttribute("src");
  await page.keyboard.press("Escape");
  await expect(page.locator("#lightbox[data-closing]")).toHaveCount(1);

  const loaded = page.waitForResponse((response) => files.includes(response.url()));
  sendLarge();
  const large = await loaded;
  await large.finished();
  await page.evaluate((src) => Object.assign(new Image(), { src }).decode(), large.url());
  await expect(photo(page)).toHaveAttribute("src", thumbnail!);
});

test("next photo slides in from the side it comes from, while the old one leaves to the other", async ({ page }) => {
  await page.goto(GALLERY);
  await page.locator(".gallery a").first().click();
  await expect(page.locator("#lightbox")).toBeVisible();
  await animationsDone(page);
  await page.addStyleTag({ content: ".lightbox { transition-duration: 60s !important }" });
  const leaving = page.locator("#lightbox .leaving");
  for (const [key, number, side] of [["ArrowRight", 2, 1], ["ArrowLeft", 1, -1]] as const) {
    await page.keyboard.press(key);
    await expect(page.locator(".lightbox-position")).toHaveText(new RegExp(`^${number} of `));
    await expect(leaving).toHaveCount(1);
    await expect(leaving).toHaveAttribute("alt", "");
    expect(Math.sign(await centerOf(photo(page)))).toBe(side);
    await page.evaluate(() => document.querySelectorAll("#lightbox img").forEach((image) => image.getAnimations().forEach((animation) => { animation.currentTime = 59_000; })));
    expect(Math.sign(await centerOf(leaving))).toBe(-side);
    await page.evaluate(() => document.querySelectorAll("#lightbox img").forEach((image) => image.getAnimations().forEach((animation) => animation.finish())));
    await expect(leaving).toHaveCount(0);
    expect(Math.abs(await centerOf(photo(page)))).toBeLessThan(1);
  }
});

// With the time set too, because pause() alone takes effect only a moment later.
const pauseAt = (image: Locator, time: number) => image.evaluate((element, currentTime) => {
  for (const animation of element.getAnimations()) {
    animation.pause();
    animation.currentTime = currentTime;
  }
}, time);

const touch = (page: Page, type: string, clientX: number) => page.locator("#lightbox").evaluate((dialog, [name, x]) => {
  dialog.dispatchEvent(new PointerEvent(name, { pointerType: "touch", isPrimary: true, bubbles: true, clientX: x, clientY: 100 }));
}, [type, clientX] as const);

test("swiped photo leaves in the direction of the finger, also after a long way", async ({ page }) => {
  await page.goto(GALLERY);
  await page.locator(".gallery a").first().click();
  await expect(page.locator("#lightbox")).toBeVisible();
  await animationsDone(page);
  await page.addStyleTag({ content: ".lightbox { transition-duration: 60s !important }" });
  await touch(page, "pointerdown", 350);
  await touch(page, "pointermove", 50);
  await touch(page, "pointerup", 50);
  const leaving = page.locator("#lightbox .leaving");
  await expect(leaving).toHaveCount(1);
  await leaving.evaluate((image) => image.getAnimations().forEach((animation) => { animation.currentTime = 59_000; }));
  expect(await centerOf(leaving)).toBeLessThan(-350);
});

test("photo caught on its way stays under the finger", async ({ page }) => {
  await page.goto(GALLERY);
  await page.locator(".gallery a").first().click();
  await expect(page.locator("#lightbox")).toBeVisible();
  await animationsDone(page);
  await page.addStyleTag({ content: ".lightbox { transition-duration: 60s !important }" });
  await page.keyboard.press("ArrowRight");
  await expect(page.locator("#lightbox .leaving")).toHaveCount(1);
  await pauseAt(photo(page), 2000);
  const caughtAt = await centerOf(photo(page));
  expect(caughtAt).toBeGreaterThan(20);
  await touch(page, "pointerdown", 200);
  await touch(page, "pointermove", 190);
  expect(await centerOf(photo(page))).toBeCloseTo(caughtAt - 10, 0);
  await touch(page, "pointermove", 180);
  expect(await centerOf(photo(page))).toBeCloseTo(caughtAt - 20, 0);
  expect(Number(await styleOf(photo(page), "opacity"))).toBeLessThan(0.5);

  // Back where the finger started, the photo still has to return to its place.
  await touch(page, "pointermove", 200);
  await touch(page, "pointerup", 200);
  await page.evaluate(() => document.querySelectorAll("#lightbox img").forEach((image) => image.getAnimations().forEach((animation) => animation.finish())));
  expect(Math.abs(await centerOf(photo(page)))).toBeLessThan(1);
});

test("photo touched while it grows does not jump to its full size", async ({ page }) => {
  await page.goto(GALLERY);
  await page.addStyleTag({ content: ".lightbox { transition-duration: 60s !important }" });
  await page.locator(".gallery a").first().click();
  await expect(page.locator("#lightbox")).toBeVisible();
  await pauseAt(photo(page), 2000);
  const { width } = await box(photo(page));
  await touch(page, "pointerdown", 200);
  await touch(page, "pointermove", 190);
  expect((await box(photo(page))).width).toBeCloseTo(width, 0);
});

test("paging fast leaves one photo, in its place", async ({ page }) => {
  await page.goto(GALLERY);
  await page.locator(".gallery a").first().click();
  await expect(page.locator("#lightbox")).toBeVisible();
  for (let index = 2; index <= 5; index += 1) {
    await page.keyboard.press("ArrowRight");
    await expect(page.locator(".lightbox-position")).toHaveText(new RegExp(`^${index} of `));
  }
  await page.keyboard.press("ArrowLeft");
  await expect(page.locator(".lightbox-position")).toHaveText(/^4 of /);
  await animationsDone(page);
  await expect(page.locator("#lightbox figure img")).toHaveCount(1);
  await expect(photo(page)).toHaveCSS("opacity", "1");
  expect(Math.abs(await centerOf(photo(page)))).toBeLessThan(1);
});

const expectMovesFrom = async (page: Page, entry: Locator, before: Point) => {
  await expect.poll(() => entry.evaluate((element) => window.photoMoves.some(({ effect }) => (effect as KeyframeEffect).target === element))).toBe(true);
  expect(distance(await middleOf(entry), before)).toBeLessThan(2);
  await expect(entry).toHaveCSS("opacity", "1");
  await page.evaluate(() => window.photoMoves.forEach((animation) => animation.finish()));
  expect(distance(await middleOf(entry), before)).toBeGreaterThan(10);
};

// Keeps one photo of each of two countries, so that the second one has to move.
const openTwoCountries = async (page: Page) => {
  await recordAnimations(page);
  await page.goto(GALLERY);
  const countries = await page.evaluate(() => {
    const first = new Map<string, HTMLElement>();
    for (const item of document.querySelectorAll<HTMLElement>(".gallery > li")) {
      if (first.size < 2 && !first.has(item.dataset.country!)) first.set(item.dataset.country!, item);
      else item.remove();
    }
    return [...first.keys()] as [string, string];
  });
  const [first, second] = [page.locator(".gallery > li").first(), page.locator(".gallery > li").last()];
  await second.scrollIntoViewIfNeeded();
  await page.mouse.move(0, 0);
  // Picked by hand, the filter would scroll the page back up first.
  const choose = (country: string) => page.locator(`[data-filter="country"] [value="${country}"]`).evaluate((choice: HTMLElement) => choice.click());
  return { first, second, choose, countries };
};

test("photos move to their new place when filtered, and new ones fade in", async ({ page }) => {
  const { first, second, choose, countries } = await openTwoCountries(page);
  const before = await middleOf(second);
  await choose(countries[1]);
  await expectMovesFrom(page, second, before);
  await choose("");
  await expect(first).toHaveCSS("opacity", "0");
});

test("photo that becomes larger when filtered starts at its old size and never makes the page wider @desktop", async ({ page }) => {
  await page.setViewportSize({ width: 810, height: 1080 });
  const { second, choose, countries } = await openTwoCountries(page);
  const before = await box(second);
  await choose(countries[1]);
  expect((await box(second)).width / before.width).toBeCloseTo(1, 1);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0);
  await page.evaluate(() => window.photoMoves.forEach((animation) => animation.finish()));
  expect((await box(second)).width).toBeGreaterThan(before.width * 1.5);
});

test("photos filtered again on their way go on from there", async ({ page }) => {
  const { second, choose, countries } = await openTwoCountries(page);
  await choose(countries[1]);
  await page.evaluate(() => window.photoMoves.forEach((animation) => { animation.currentTime = Number(animation.effect!.getTiming().duration) / 2; }));
  const onTheWay = await middleOf(second);
  await choose("");
  expect(distance(await middleOf(second), onTheWay)).toBeLessThan(2);
  expect(await second.evaluate((item) => item.getAnimations().length)).toBe(1);
});

test("photo that is still fading in goes on from there when filtered again", async ({ page }) => {
  const { first, choose, countries } = await openTwoCountries(page);
  await choose(countries[1]);
  await choose("");
  await first.evaluate((item) => item.getAnimations().forEach((animation) => { animation.currentTime = 40; }));
  const opacity = Number(await styleOf(first, "opacity"));
  expect(opacity).toBeGreaterThan(0);
  expect(opacity).toBeLessThan(1);
  await choose(countries[0]);
  expect(Number(await styleOf(first, "opacity"))).toBeCloseTo(opacity, 1);
});

test("search results that stay move to their new place, and new ones fade in", async ({ page }) => {
  await recordAnimations(page);
  await page.goto("/search/");
  const input = page.locator("#search-input");
  await input.fill("privac");
  const results = page.locator(".search-results > li");
  await expect(results.first()).toHaveCSS("opacity", "0");
  await page.evaluate(() => window.photoMoves.forEach((animation) => animation.finish()));
  await expect(results.first()).toHaveCSS("opacity", "1");
  const kept = await results.first().locator("a").getAttribute("href");
  const before = await middleOf(results.first());
  await input.fill("privacy");
  const entry = page.locator(".search-results > li", { has: page.locator(`a[href="${kept}"]`) });
  await expect(entry).toHaveCSS("opacity", "1");
  expect(distance(await middleOf(entry), before)).toBeLessThan(2);
});

for (const [name, path, buttonClass, menuId] of [["theme menu", "/uses/", ".theme-button", "#theme-menu"], ["country filter", GALLERY, "[data-filter=country] .filter-button", "#country-menu"]] as const) {
  test(`${name} fades out where it was`, async ({ page }) => {
    await page.goto(path);
    test.skip(!(await page.evaluate(() => "popover" in HTMLElement.prototype)), "closes without animation in this browser");
    await page.addStyleTag({ content: ".popover-menu { animation-duration: 60s !important }" });
    await page.locator(buttonClass).click();
    const menu = page.locator(menuId);
    await expect(menu).toBeVisible();
    await animationsDone(page);
    const { left, top } = await box(menu);
    await page.keyboard.press("Escape");
    await expect(page.locator(buttonClass)).toBeFocused();
    await expect(menu).toBeVisible();
    const closing = await box(menu);
    expect(Math.abs(closing.left - left)).toBeLessThan(1);
    expect(Math.abs(closing.top - top)).toBeLessThan(2);
    await menu.evaluate((element) => element.getAnimations().forEach((animation) => animation.finish()));
    await expect(menu).toBeHidden();
  });

  test(`${name} closed right after it opened fades out in full`, async ({ page }) => {
    await page.goto(path);
    test.skip(!(await page.evaluate(() => "popover" in HTMLElement.prototype)), "closes without animation in this browser");
    await page.addStyleTag({ content: ".popover-menu { animation-duration: 60s !important }" });
    await page.clock.install();
    await page.locator(buttonClass).click();
    await page.keyboard.press("Escape");
    await expect(page.locator(menuId)).toHaveAttribute("data-closing", "");
    await page.clock.runFor(1000);
    expect(await page.locator(menuId).evaluate((element) => element.getAnimations().map((animation) => (animation as CSSAnimation).animationName))).toContain("menu-close");
  });
}

for (const [button, menu] of [[".theme-button", "#theme-menu"], ["[data-filter=country] .filter-button", "#country-menu"]] as const) {
  test(`${menu} appears even if the browser holds its animation back`, async ({ page }) => {
    await page.goto(GALLERY);
    await page.addStyleTag({ content: ".popover-menu:popover-open { transition-delay: 60s !important; }" });
    await page.locator(button).click();
    await expect(page.locator(menu)).toHaveCSS("opacity", "1");
  });
}

test("image zoomed while it opens stays on the screen @phone", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 800 });
  await recordAnimations(page);
  await page.goto(POST_WITH_IMAGES);
  await page.locator(".post-image").first().click();
  await expect(page.locator("#lightbox")).toBeVisible();
  await page.locator(".lightbox-zoom").evaluate((button: HTMLElement) => button.click());
  const { top, bottom } = await box(photo(page));
  expect(top).toBeLessThan(800);
  expect(bottom).toBeGreaterThan(0);
});

test("image grows from its old size when zoomed @phone", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 800 });
  await page.goto(POST_WITH_IMAGES);
  await page.locator(".post-image").first().click();
  await expect(photo(page)).toHaveAttribute("src", await page.locator(".post-image").first().evaluate(({ href }: HTMLAnchorElement) => href));
  await animationsDone(page);
  const fitted = await box(photo(page));
  await page.addStyleTag({ content: ".lightbox { transition-duration: 60s !important }" });
  await page.locator(".lightbox-zoom").click();
  const start = await box(photo(page));
  expect(start.width / fitted.width).toBeCloseTo(1, 1);
  expect(Math.abs(start.top - fitted.top)).toBeLessThan(20);
  await page.evaluate(() => document.getAnimations().forEach((animation) => (animation.effect as KeyframeEffect).target!.matches("#lightbox img") && animation.finish()));
  expect((await box(photo(page))).width).toBeGreaterThan(fitted.width * 1.1);
});

test("large image waits until the zoom has ended @desktop", async ({ page }) => {
  // Only screens this wide show a smaller version in the post.
  await page.setViewportSize({ width: 1900, height: 800 });
  await page.goto(POST_WITH_IMAGES);
  const link = page.locator(".post-image").first();
  const large = await link.evaluate(({ href }: HTMLAnchorElement) => href);
  let release!: () => void;
  const released = new Promise<void>((resolve) => { release = resolve; });
  await page.route(large, async (route) => {
    await released;
    await route.continue();
  });
  // Only a loaded image has the smaller version to show first.
  await link.scrollIntoViewIfNeeded();
  await expect.poll(() => link.locator("img").evaluate(({ naturalWidth }: HTMLImageElement) => naturalWidth)).toBeGreaterThan(0);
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

const SIDES: [number, number][] = [[-1, 0], [1, 0]];
const CORNERS: [number, number][] = [[1, -1], [1, 1]];

for (const [name, path, selector, edges] of [["recent photo", "/", ".recent-photos li", CORNERS], ["photo of the gallery", GALLERY, ".gallery li", CORNERS], ["link to the next post", POST, ".post-nav a", SIDES]] as const) {
  test(`${name} does not flicker under a pointer at its edge @desktop`, async ({ page, hasTouch }) => {
    test.skip(hasTouch, "needs a pointer that hovers");
    await page.setViewportSize({ width: 1200, height: 900 });
    await page.goto(path);
    const element = page.locator(selector).first();
    await element.scrollIntoViewIfNeeded();
    const points = await element.evaluate((target: HTMLElement, directions) => {
      const { left, top, width, height } = target.getBoundingClientRect();
      const { transform } = getComputedStyle(target);
      return directions.map(([x, y]): [number, number] => {
        const edge = new DOMMatrix(transform).transformPoint({ x: x * (target.offsetWidth / 2 - 1), y: y * (target.offsetHeight / 2 - 1) });
        return [left + width / 2 + edge.x, top + height / 2 + edge.y];
      });
    }, edges);
    for (const [x, y] of points) {
      await page.mouse.move(0, 0);
      await animationsDone(page);
      await page.mouse.move(x, y);
      expect(await element.evaluate((target) => target.matches(":hover"))).toBe(true);
      await element.evaluate((target) => {
        window.exits = 0;
        target.addEventListener("mouseleave", () => { window.exits += 1; });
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

test("menu icons tilt under the pointer without turning into a blurry bitmap", async ({ page }) => {
  await page.goto("/uses/");
  test.skip(!(await page.evaluate(() => matchMedia("(hover: hover)").matches)), "needs a pointer that hovers");
  test.skip(!(await page.evaluate(() => "registerProperty" in CSS)), "tilts at once in this browser");
  await page.addStyleTag({ content: ".menu .icon { transition-duration: 60s !important }" });
  const icon = page.locator(".theme-button .icon:visible");
  await page.locator(".theme-button").hover();
  // Chrome only draws an icon anew for each frame if the animated property is not the transform itself.
  expect(await icon.evaluate((element) => element.getAnimations().map((animation) => (animation as CSSTransition).transitionProperty))).toEqual(["--tilt"]);
  await icon.evaluate((element) => element.getAnimations().forEach((animation) => animation.finish()));
  await expect(icon).toHaveCSS("transform", /^matrix\(0\.99/);
});

test("icons shrink while pressed @desktop", async ({ page }) => {
  await page.setViewportSize({ width: 1200, height: 800 });
  const pressed = async (button: Locator) => {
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
  expect(await pressed(page.locator(".lightbox-next"))).toBe("matrix(0.8, 0, 0, 0.8, 0, 0)");
});

for (const [name, path, selector] of [["recent photos", "/", ".recent-photos li"], ["photos of the gallery", GALLERY, ".gallery li"]] as const) {
  test(`${name} hang askew and straighten under the pointer`, async ({ page, hasTouch }) => {
    test.skip(hasTouch, "needs a pointer that hovers");
    await page.goto(path);
    const print = page.locator(selector).first();
    await expect(print).not.toHaveCSS("transform", "none");
    await print.hover();
    await expect(print).toHaveCSS("transform", "none");
  });
}

test("linked photo is there at once", async ({ page }) => {
  await page.goto(GALLERY);
  const id = await page.locator(".gallery a").nth(3).getAttribute("id");
  await recordAnimations(page);
  await page.addInitScript(() => {
    window.transitions = [];
    addEventListener("transitionrun", ({ target, propertyName }) => {
      // Chrome 141 rests the pointer on the close button at the top left.
      const element = target as Element;
      if (element.closest(".lightbox") && !element.matches(":hover")) window.transitions.push(propertyName);
    }, true);
  });
  await page.goto(`${GALLERY}?linked#${id}`);
  await expect(page.locator("#lightbox")).toBeVisible();
  await expect(page.locator("html[data-opening-photo]")).toHaveCount(0);
  expect(await page.evaluate(() => [...window.transitions, ...window.photoMoves])).toEqual([]);
});

test("table of contents unrolls and rolls up again, with its entries in place @phone", async ({ page, browser, browserName }) => {
  await page.setViewportSize({ width: 390, height: 700 });
  await page.goto(POST);
  const canUnroll = await page.evaluate(() => CSS.supports("selector(::details-content)") && CSS.supports("transition-behavior", "allow-discrete"));
  test.skip(!canUnroll, "opens without animation in this browser");
  await page.addStyleTag({ content: ".toc details > ul, .toc details::details-content { transition-duration: 60s !important }" });
  const list = page.locator(".toc details > ul");
  const isUncovered = () => list.evaluate((element) => {
    const { left, top, width, height } = element.getBoundingClientRect();
    return Boolean(document.elementFromPoint(left + width / 2, top + height / 2)?.closest(".toc ul"));
  });
  const finish = () => page.evaluate(() => document.getAnimations().forEach((animation) => (animation.effect as KeyframeEffect).target!.closest(".toc") && animation.finish()));
  await page.locator(".toc summary").click();
  await expect(page.locator(".toc details[open]")).toHaveCount(1);
  expect(await isUncovered()).toBe(false);
  const { top } = await box(list);
  await finish();
  expect(await isUncovered()).toBe(true);
  expect((await box(list)).top).toBe(top);
  test.skip(browserName === "webkit" && browser.version() === "26.0", "Safari 26.0 hides closed details at once");
  await page.locator(".toc summary").click();
  await expect(page.locator(".toc details[open]")).toHaveCount(0);
  expect(await isUncovered()).toBe(true);
  await finish();
  expect(await isUncovered()).toBe(false);
});

for (const [name, width] of [["bar", 390], ["sidebar", 1440]] as const) {
  test(`turning arrow of the table of contents brings up no scrollbar (${name}) ${deviceFor({ width })}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await page.goto(POST);
    await page.addStyleTag({ content: ".toc-chevron { transition-duration: 60s !important }" });
    await page.locator(".toc summary").click();
    await page.evaluate(() => document.querySelector(".toc-chevron")!.getAnimations().forEach((animation) => { animation.currentTime = 15_000; }));
    const scrollers = await page.evaluate(() => [document.documentElement, document.querySelector(".toc")!].filter((element) => {
      const { overflowX } = getComputedStyle(element);
      const canScroll = element === document.documentElement ? overflowX !== "hidden" : /auto|scroll/.test(overflowX);
      return canScroll && element.scrollWidth > element.clientWidth;
    }).length);
    expect(scrollers).toBe(0);
  });
}

test("pages fade into each other", async ({ page }) => {
  await page.addInitScript(() => addEventListener("pagereveal", ({ viewTransition }) => { window.hasFade = Boolean(viewTransition); }));
  await page.goto("/uses/");
  test.skip(!(await page.evaluate(() => "CSSViewTransitionRule" in window)), "changes pages without a fade in this browser");
  await page.locator('.site-header a[href$="/favorites/"]').click();
  await expect(page).toHaveURL(/\/favorites\/$/);
  await expect.poll(() => page.evaluate(() => window.hasFade)).toBe(true);
});

// Not in the types of TypeScript, because only Chromium has it.
type LayoutShift = PerformanceEntry & { value: number };
type Action = [path: string, act: (page: Page) => Promise<void>];

const actions: Record<string, Action> = {
  "home page": ["/", async () => {}],
  "theme menu": ["/uses/", (page) => page.locator(".theme-button").click()],
  "table of contents": [POST, (page) => page.locator(".toc summary").click()],
  "photo viewer": [GALLERY, async (page) => {
    await page.locator(".gallery a").first().click();
    await expect(page.locator("#lightbox")).toBeVisible();
  }],
  paging: [GALLERY, async (page) => {
    await page.locator(".gallery a").first().click();
    await expect(page.locator("#lightbox")).toBeVisible();
    await animationsDone(page);
    await page.keyboard.press("ArrowRight");
    await expect(page.locator(".lightbox-position")).toHaveText(/^2 of /);
  }],
};

// They move the page on purpose, right after an input.
const listChanges: Record<string, Action> = {
  "country filter": [GALLERY, (page) => page.locator('[data-filter="country"] [value]').nth(1).evaluate((choice: HTMLElement) => choice.click())],
  "search results": ["/search/", async (page) => {
    await page.locator("#search-input").fill("privacy");
    await expect(page.locator(".search-results > li").first()).toBeVisible();
  }],
};

const recordShifts = (page: Page) => page.evaluate(() => {
  window.shifts = 0;
  if (!window.PerformanceObserver.supportedEntryTypes.includes("layout-shift")) return;
  new PerformanceObserver((list) => {
    for (const { value } of list.getEntries() as LayoutShift[]) window.shifts += value;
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
    await animationsDone(page);
    await page.keyboard.press("Escape");
    await animationsDone(page);
    expect(await page.evaluate(() => window.shifts)).toBe(0);
  });
}

for (const [name, [path, act]] of Object.entries(listChanges)) {
  test(`${name} only animates what is cheap`, async ({ page }) => {
    await page.goto(path);
    await act(page);
    for (const property of await animatedProperties(page)) expect([...CHEAP, ...CHEAP_IF_SMALL]).toContain(property);
    await animationsDone(page);
  });
}

for (const [name, [path, act]] of Object.entries({ ...actions, ...listChanges })) {
  test(`${name} stands still with reduced motion`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto(path);
    await act(page);
    expect(await animatedProperties(page)).toEqual([]);
  });
}

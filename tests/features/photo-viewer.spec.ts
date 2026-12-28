import type { Locator, Page } from "@playwright/test";
import { POST_WITH_IMAGES, animationsDone, attributeOf, box, defined, deviceFor, expect, hiddenFocusFrame, largeFiles, styleOf, test } from "../helpers.ts";

const GALLERY = "/photos/";

const photos = (page: Page): Locator => page.locator(".gallery a");
const viewer = (page: Page): Locator => page.locator("#lightbox");
const shownImage = (page: Page): Locator => page.locator("#lightbox figure img:first-child");
const position = (page: Page): Locator => page.locator(".lightbox-position");

const openPhoto = async (page: Page, index = 0): Promise<void> => {
  await page.goto(GALLERY);
  await photos(page).nth(index).click();
  await expect(viewer(page)).toBeVisible();
};

const openPostImage = async (page: Page): Promise<void> => {
  await page.goto(POST_WITH_IMAGES);
  const image = page.locator(".post-image").first();
  await image.click();
  await expect(shownImage(page)).toHaveAttribute("src", await image.evaluate(({ href }: HTMLAnchorElement) => href));
  await animationsDone(page);
};

test("shows the photo with its caption, position and original", async ({ page }) => {
  await openPhoto(page);
  const photo = photos(page).first();
  await expect(shownImage(page)).toHaveAttribute("alt", await attributeOf(photo, "data-caption"));
  const [largest] = (await largeFiles(photo)).slice(-1);
  await expect.poll(() => shownImage(page).evaluate(({ src }: HTMLImageElement) => src)).toBe(largest);
  await expect(page.locator(".lightbox-caption")).toHaveText(await attributeOf(photo, "data-caption"));
  await expect(page.locator("figcaption a")).toHaveAttribute("href", await attributeOf(photo, "data-original"));
  await expect(position(page)).toHaveText(`1 of ${await photos(page).count()}`);
});

test("pages with keys and buttons and stops at both ends", async ({ page }) => {
  await openPhoto(page);
  const count = await photos(page).count();
  const [previous, next] = [page.locator(".lightbox-prev"), page.locator(".lightbox-next")];
  await expect(previous).toBeDisabled();
  await next.click();
  await expect(position(page)).toHaveText(/^2 of /u);
  await previous.click();
  await expect(position(page)).toHaveText(/^1 of /u);
  await page.keyboard.press("ArrowRight");
  await expect(position(page)).toHaveText(/^2 of /u);
  await page.keyboard.press("ArrowLeft");
  await expect(position(page)).toHaveText(/^1 of /u);
  await page.keyboard.press("End");
  await expect(position(page)).toHaveText(`${count} of ${count}`);
  await expect(next).toBeDisabled();
  await page.keyboard.press("ArrowRight");
  await expect(position(page)).toHaveText(`${count} of ${count}`);
  await page.keyboard.press("Home");
  await expect(position(page)).toHaveText(/^1 of /u);
});

test("keeps the photo in the address and returns the focus when closed", async ({ page }) => {
  await openPhoto(page);
  await page.keyboard.press("ArrowRight");
  await expect(page).toHaveURL(new RegExp(`#${await attributeOf(photos(page).nth(1), "id")}$`, "u"));
  await page.keyboard.press("Escape");
  await expect(viewer(page)).toBeHidden();
  await expect(photos(page).nth(1)).toBeFocused();
  await expect(page).toHaveURL(/\/photos\/$/u);
});

for (const [name, viewport] of [["phone", { width: 390, height: 800 }], ["desktop", { width: 1440, height: 800 }]] as const) {
  test(`shows the whole focus frame of every button (${name}) ${deviceFor(viewport)}`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await page.goto(GALLERY);
    await photos(page).nth(1).press("Enter");
    await expect(viewer(page)).toBeVisible();
    for (const button of [".lightbox-close", ".lightbox-prev", ".lightbox-next"]) {
      expect(await hiddenFocusFrame(page.locator(button))).toBe(0);
    }
  });
}

test("closes with its button and with a click beside the photo", async ({ page }) => {
  await openPhoto(page);
  await page.locator(".lightbox-close").click();
  await expect(viewer(page)).toBeHidden();

  await photos(page).first().click();
  await expect(viewer(page)).toBeVisible();
  await animationsDone(page);
  const [image, dialog] = [await box(shownImage(page)), await box(viewer(page))];
  const beside = image.top > image.left ? { x: dialog.width / 2, y: image.top / 2 + 20 } : { x: image.left / 2, y: dialog.height * 0.8 };
  await page.mouse.click(beside.x, beside.y);
  await expect(viewer(page)).toBeHidden();
});

test("closes at once when asked a second time", async ({ page }) => {
  await openPhoto(page);
  await animationsDone(page);
  await page.addStyleTag({ content: ".lightbox { transition-duration: 60s !important }" });
  await page.keyboard.press("Escape");
  await expect(page.locator("#lightbox[data-closing]")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(viewer(page)).toBeHidden();
  await expect(photos(page).first()).toBeFocused();
});

test("stays closing when it is zoomed or touched meanwhile @phone", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 800 });
  await openPostImage(page);
  await page.addStyleTag({ content: ".lightbox { transition-duration: 1s !important }" });
  const [image, middle] = [shownImage(page), { x: 195, y: 400 }];
  await page.keyboard.press("Escape");
  await expect(page.locator("#lightbox[data-closing]")).toHaveCount(1);
  await page.locator(".lightbox-zoom").evaluate((button: HTMLElement) => { button.click(); });
  await page.mouse.click(middle.x, middle.y);
  expect(await image.evaluate((element) => element.getAnimations().length)).toBeLessThanOrEqual(1);
  await expect(viewer(page)).toBeHidden();
  await expect(page.locator("#lightbox[data-closing]")).toHaveCount(0);
});

const startClosing = async (page: Page): Promise<void> => {
  await page.addStyleTag({ content: ".lightbox { transition-duration: 60s !important }" });
  await page.keyboard.press("Escape");
  await expect(page.locator("#lightbox[data-closing]")).toHaveCount(1);
};

// 0 in the middle of the window, 0.5 at its top and bottom.
const distanceFromPageMiddle = async (page: Page, photo: Locator): Promise<number> => {
  const { top, bottom } = await box(photo);
  return Math.abs((top + bottom) / 2 / await page.evaluate(() => innerHeight) - 0.5);
};

test("page brings the photo shown last to its middle before it shrinks back", async ({ page }) => {
  await openPhoto(page, 6);
  for (let number = 8; number <= 13; number += 1) {
    await page.keyboard.press("ArrowRight");
    await expect(position(page)).toHaveText(new RegExp(`^${number} of `, "u"));
  }
  await startClosing(page);
  expect(await distanceFromPageMiddle(page, photos(page).nth(12))).toBeLessThan(0.05);
});

// click() may scroll the page first, and does so in older Firefox.
const clickInPlace = async (page: Page, photo: Locator): Promise<void> => {
  const { left, top } = await box(photo);
  await page.mouse.click(left + 60, top + 30);
};

test("page stays where it is when only one photo in full view was looked at", async ({ page }) => {
  await page.goto(GALLERY);
  const photo = photos(page).nth(6);
  await photo.evaluate((link) => { link.scrollIntoView({ block: "end" }); });
  await page.evaluate(() => { scrollBy(0, 20); });
  const before = await page.evaluate(() => scrollY);
  await clickInPlace(page, photo);
  await expect(viewer(page)).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(viewer(page)).toBeHidden();
  expect(await page.evaluate(() => scrollY)).toBe(before);
});

test("photo opened at the edge of the window comes to the middle", async ({ page }) => {
  await page.goto(GALLERY);
  const photo = photos(page).nth(6);
  await photo.evaluate((link) => { scrollTo(0, link.getBoundingClientRect().top + scrollY - innerHeight + 60); });
  await clickInPlace(page, photo);
  await expect(viewer(page)).toBeVisible();
  await startClosing(page);
  expect(await distanceFromPageMiddle(page, photo)).toBeLessThan(0.05);
});

for (const [name, viewport] of [["landscape phone", { width: 844, height: 390 }], ["desktop", { width: 1100, height: 700 }]] as const) {
  test(`caption stays on top of the photos while paging (${name}) ${deviceFor(viewport)}`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await openPhoto(page, 3);
    await animationsDone(page);
    await page.addStyleTag({ content: ".lightbox { transition-duration: 60s !important }" });
    for (const key of ["ArrowRight", "ArrowLeft"]) {
      await page.keyboard.press(key);
      await expect(page.locator("#lightbox .leaving")).toHaveCount(1);
      const corner = await page.locator("#lightbox figcaption").evaluate((caption) => {
        const { left, bottom } = caption.getBoundingClientRect();
        return document.elementFromPoint(left + 4, bottom - 4) === caption;
      });
      expect(corner).toBe(true);
    }
  });
}

const shownFile = (page: Page): Promise<string> => shownImage(page).evaluate(({ currentSrc }: HTMLImageElement) => currentSrc);

// The picture of a video can be too small for a second size.
const openInTwoSizes = async (page: Page): Promise<string[]> => {
  await page.goto(GALLERY);
  const photo = page.locator(".gallery a:not([data-video])").first();
  await photo.click();
  await expect(viewer(page)).toBeVisible();
  return largeFiles(photo);
};

for (const [name, viewport, index] of [["phone", { width: 390, height: 800 }, 0], ["very large screen", { width: 2560, height: 1700 }, 1]] as const) {
  test(`loads the photo only as large as it is shown (${name}) ${deviceFor(viewport)}`, async ({ page }) => {
    await page.setViewportSize(viewport);
    const files = await openInTwoSizes(page);
    await expect.poll(() => shownFile(page)).toBe(files[index]);
  });
}

test("loads the largest file when the photo is zoomed with two fingers @phone", async ({ page, browserName }) => {
  test.skip(browserName !== "chromium", "only Chromium can pinch in a test");
  const files = await openInTwoSizes(page);
  await expect.poll(() => shownFile(page)).toBe(files[0]);
  await animationsDone(page);
  const client = await page.context().newCDPSession(page);
  await client.send("Input.synthesizePinchGesture", { x: 200, y: 400, scaleFactor: 2 });
  await expect.poll(() => shownFile(page)).toBe(files[1]);
});

test("opens although the large photo cannot be loaded", async ({ page }) => {
  await page.goto(GALLERY);
  const files = await largeFiles(photos(page).first());
  await page.route((url) => files.includes(url.href), (route) => route.abort());
  await openPhoto(page);
  await expect(page.locator(".lightbox-caption")).not.toHaveText("");
  await page.keyboard.press("Escape");
  await expect(viewer(page)).toBeHidden();
});

test("arrow keys work after opening a link to a photo", async ({ page }) => {
  await page.goto(GALLERY);
  const id = await attributeOf(photos(page).first(), "id");
  await page.goto(`${GALLERY}?linked#${id}`);
  await animationsDone(page);
  await page.keyboard.press("ArrowRight");
  await expect(position(page)).toHaveText(/^2 of /u);
});

test("opens a linked photo, also when the address changes", async ({ page }) => {
  await page.goto(GALLERY);
  const ids = await photos(page).evaluateAll((all) => all.map(({ id }) => id));
  await page.goto(`${GALLERY}?linked#${defined(ids[3])}`);
  await expect(position(page)).toHaveText(/^4 of /u);
  await page.keyboard.press("Escape");
  await expect(viewer(page)).toBeHidden();
  await page.evaluate((id) => { location.hash = id; }, defined(ids[5]));
  await expect(position(page)).toHaveText(/^6 of /u);
});

test("linked photo loads before the script of the viewer @desktop", async ({ page }) => {
  await page.route("**/lightbox.mjs*", (route) => route.abort());
  await page.goto(GALLERY);
  const id = await attributeOf(photos(page).nth(3), "id");
  const files = await largeFiles(photos(page).nth(3));
  const response = page.waitForResponse((candidate) => files.includes(candidate.url()));
  await page.goto(`${GALLERY}?linked#${id}`);
  expect((await response).status()).toBe(200);
});

test("page is not left covered when a link names no photo or the viewer fails to load @desktop", async ({ page }) => {
  await page.goto(`${GALLERY}#99999`);
  await expect(page.locator("html[data-opening-photo]")).toHaveCount(0);
  await page.route("**/lightbox.mjs*", (route) => route.abort());
  await page.goto(`${GALLERY}?blocked#99999`);
  await expect(page.locator("html[data-opening-photo]")).toHaveCount(0);
});

test("modified clicks keep their normal meaning @desktop", async ({ page }) => {
  await page.goto(GALLERY);
  const isHandled = await photos(page).first().evaluate((link) => {
    const click = new MouseEvent("click", { bubbles: true, cancelable: true, ctrlKey: true });
    let handled: boolean | undefined;
    addEventListener("click", (event) => { handled = event.defaultPrevented; event.preventDefault(); }, { once: true });
    link.dispatchEvent(click);
    return handled;
  });
  expect(isHandled).toBe(false);
  await expect(viewer(page)).toBeHidden();
});

for (const [name, viewport, controls] of [["portrait phone", { width: 390, height: 800 }, "below"], ["small window", { width: 600, height: 420 }, "below"], ["landscape phone", { width: 844, height: 390 }, "side"], ["desktop", { width: 1440, height: 800 }, "side"]] as const) {
  test(`photo fits the screen and no control covers it (${name}) ${deviceFor(viewport)}`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await openPhoto(page);
    await expect(viewer(page)).toHaveAttribute("data-controls", controls);
    await animationsDone(page);
    const image = await box(shownImage(page));
    expect(image.left).toBeGreaterThanOrEqual(0);
    expect(image.top).toBeGreaterThanOrEqual(0);
    expect(image.right).toBeLessThanOrEqual(viewport.width + 1);
    expect(image.bottom).toBeLessThanOrEqual(viewport.height + 1);
    const next = await box(page.locator(".lightbox-next"));
    expect(next.left >= image.right - 1 || next.top >= image.bottom - 1).toBe(true);
  });
}

test("controls move when the window is resized @desktop", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 800 });
  await openPhoto(page);
  await page.setViewportSize({ width: 390, height: 800 });
  await expect(viewer(page)).toHaveAttribute("data-controls", "below");
});

test("page behind does not scroll", async ({ page }) => {
  await openPhoto(page);
  expect(await styleOf(page.locator("html"), "overflow-y")).toBe("hidden");
});

test("photos of the gallery and the arrows change their look without a fade @phone", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 800 });
  await openPhoto(page);
  const fading = await page.evaluate(() => [...document.querySelectorAll(".gallery a, .gallery a *, .lightbox-nav *")].filter((element) => {
    const { transitionProperty, transitionDuration, animationName } = getComputedStyle(element);
    const onlyMoves = ["transform", "--tilt, --size"].includes(transitionProperty) || (element.matches(".gallery a") && !/opacity|filter|all/u.test(transitionProperty));
    return (transitionDuration !== "0s" && !onlyMoves) || animationName !== "none";
  }).length);
  expect(fading).toBe(0);
});

const drag = (page: Page, from: number, to: number): Promise<void> => viewer(page).evaluate((dialog, [start, end]) => {
  const pointer = (type: string, clientX: number): boolean => dialog.dispatchEvent(new PointerEvent(type, { pointerType: "touch", isPrimary: true, bubbles: true, clientX, clientY: 100 }));
  pointer("pointerdown", start);
  pointer("pointermove", end);
}, [from, to] as const);

const distanceFromMiddle = async (page: Page): Promise<number> => {
  await animationsDone(page);
  const { left, width } = await box(shownImage(page));
  const middle = await viewer(page).evaluate(({ clientWidth }) => clientWidth / 2);
  return Math.abs(left + width / 2 - middle);
};

const letGo = (page: Page, type: string, clientX: number): Promise<void> => viewer(page).evaluate((dialog, [name, x]) => {
  dialog.dispatchEvent(new PointerEvent(name, { pointerType: "touch", isPrimary: true, bubbles: true, clientX: x, clientY: 100 }));
}, [type, clientX] as const);

test("photo follows the finger, less where there is no next one, and moves back after a short or canceled swipe", async ({ page }) => {
  await openPhoto(page);
  await animationsDone(page);
  const left = async (): Promise<number> => (await box(shownImage(page))).left;
  const start = await left();
  await drag(page, 300, 260);
  expect(await left()).toBeCloseTo(start - 40, 0);
  await letGo(page, "pointerup", 260);
  await animationsDone(page);
  expect(await left()).toBeCloseTo(start, 0);
  await drag(page, 100, 300);
  expect(await left()).toBeCloseTo(start + 50, 0);
  await letGo(page, "pointercancel", 300);
  await animationsDone(page);
  expect(await left()).toBeCloseTo(start, 0);
  await expect(position(page)).toHaveText(/^1 of /u);
});

test("photo returns to the middle when a second finger starts to zoom", async ({ page }) => {
  await openPhoto(page);
  await drag(page, 300, 260);
  await viewer(page).evaluate((dialog) => dialog.dispatchEvent(new PointerEvent("pointerdown", { pointerType: "touch", isPrimary: false, bubbles: true })));
  expect(await distanceFromMiddle(page)).toBeLessThan(1);
});

test("photo opens in the middle after the viewer was closed during a swipe", async ({ page }) => {
  await openPhoto(page);
  await drag(page, 300, 200);
  await page.keyboard.press("Escape");
  await expect(viewer(page)).toBeHidden();
  await photos(page).first().click();
  await expect(viewer(page)).toBeVisible();
  expect(await distanceFromMiddle(page)).toBeLessThan(1);
});

test("swiping pages, and the first tap after it closes", async ({ page, browserName, hasTouch }) => {
  test.skip(browserName !== "chromium" || !hasTouch, "real touch events need Chromium");
  await page.goto(GALLERY);
  await photos(page).first().tap();
  await expect(viewer(page)).toBeVisible();

  // Paced like a finger: Chrome treats faster or slower input differently.
  /* eslint-disable playwright/no-wait-for-timeout */
  await page.waitForTimeout(300);
  const client = await page.context().newCDPSession(page);
  const touch = async (type: "touchStart" | "touchMove" | "touchEnd", x = 0, y = 0): Promise<void> => {
    await client.send("Input.dispatchTouchEvent", { type, touchPoints: type === "touchEnd" ? [] : [{ x, y }] });
  };
  await touch("touchStart", 320, 420);
  for (let x = 300; x >= 80; x -= 20) {
    await touch("touchMove", x, 420);
    await page.waitForTimeout(16);
  }
  await touch("touchEnd");
  await expect(position(page)).toHaveText(/^2 of /u);

  await page.waitForTimeout(100);
  const photo = await box(shownImage(page));
  await touch("touchStart", 200, photo.top / 2);
  await touch("touchEnd");
  await expect(viewer(page)).toBeHidden();
});

test("canceled and short swipes do nothing", async ({ page }) => {
  await openPhoto(page);
  await viewer(page).evaluate((dialog) => {
    const pointer = (type: string, clientX: number): boolean => dialog.dispatchEvent(new PointerEvent(type, { pointerType: "touch", isPrimary: true, clientX, clientY: 100 }));
    pointer("pointerdown", 300);
    pointer("pointercancel", 100);
    pointer("pointerup", 100);
    pointer("pointerdown", 300);
    pointer("pointerup", 270);
  });
  await expect(position(page)).toHaveText(/^1 of /u);
});

test.describe("in posts", () => {
  test("shows the image without caption, address change or needless arrows", async ({ page }) => {
    await openPostImage(page);
    const image = page.locator(".post-image").first();
    await expect(shownImage(page)).toHaveAttribute("alt", await attributeOf(image.locator("img"), "alt"));
    await expect(viewer(page).locator("figcaption")).toHaveCount(0);
    expect(new URL(page.url()).hash).toBe("");
    const count = await page.locator(".post-image").count();
    expect(await page.locator(".lightbox-nav").evaluate(({ hidden }: HTMLElement) => hidden)).toBe(count === 1);
    expect((await box(shownImage(page))).width).toBeLessThanOrEqual(Number(await image.getAttribute("data-width")));
  });

  test("zooms in and out with the button, the keyboard and a click @phone", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 800 });
    await openPostImage(page);
    const zoom = page.locator(".lightbox-zoom");
    const fitted = (await box(shownImage(page))).width;
    await zoom.click();
    await expect(zoom).toHaveAttribute("aria-label", "Zoom out");
    await animationsDone(page);
    expect((await box(shownImage(page))).width).toBeGreaterThan(fitted * 1.1);

    const scroller = viewer(page).locator("figure");
    const before = await scroller.evaluate(({ scrollLeft }) => scrollLeft);
    await page.keyboard.press("ArrowRight");
    await expect.poll(() => scroller.evaluate(({ scrollLeft }) => scrollLeft)).toBeGreaterThan(before);

    await shownImage(page).click();
    await expect(zoom).toHaveAttribute("aria-label", "Zoom in");
    await animationsDone(page);
    expect((await box(shownImage(page))).width).toBeCloseTo(fitted, 0);
  });

  test("zoom goes away when there is nothing to zoom @desktop", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 800 });
    await openPostImage(page);
    const zoom = page.locator(".lightbox-zoom");
    await zoom.focus();
    const width = Number(await page.locator(".post-image").first().getAttribute("data-width"));
    // Playwright's WebKit sometimes takes seconds before it tells the page.
    const resized = page.evaluate(() => new Promise<void>((resolve) => { addEventListener("resize", () => { resolve(); }, { once: true }); }));
    await page.setViewportSize({ width: width + 400, height: 4000 });
    await resized;
    await expect(zoom).toBeHidden();
    await expect(page.locator(".lightbox-close")).toBeFocused();
  });
});

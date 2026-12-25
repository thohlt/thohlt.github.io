import { POST_WITH_IMAGES, animationsDone, box, expect, hiddenFocusFrame, skipWhereResizingHangs, styleOf, test } from "../helpers.mjs";

const GALLERY = "/photography/";

const photos = (page) => page.locator(".gallery a");
const viewer = (page) => page.locator("#lightbox");
const shownImage = (page) => page.locator("#lightbox figure img");
const position = (page) => page.locator(".lightbox-position");

const openPhoto = async (page, index = 0) => {
  await page.goto(GALLERY);
  await photos(page).nth(index).click();
  await expect(viewer(page)).toBeVisible();
};

const openPostImage = async (page) => {
  await page.goto(POST_WITH_IMAGES);
  const image = page.locator(".post-image").first();
  await image.click();
  await expect(shownImage(page)).toHaveAttribute("src", await image.evaluate(({ href }) => href));
  await animationsDone(page);
};

test("shows the photo with its caption, position and original", async ({ page }) => {
  await openPhoto(page);
  const photo = photos(page).first();
  await expect(shownImage(page)).toHaveAttribute("alt", await photo.getAttribute("data-caption"));
  await expect(shownImage(page)).toHaveAttribute("src", await photo.evaluate(({ href }) => href));
  await expect(page.locator(".lightbox-caption")).toHaveText(await photo.getAttribute("data-caption"));
  await expect(page.locator("figcaption a")).toHaveAttribute("href", await photo.getAttribute("data-original"));
  await expect(position(page)).toHaveText(`1 of ${await photos(page).count()}`);
});

test("pages with keys and buttons and stops at both ends", async ({ page }) => {
  await openPhoto(page);
  const count = await photos(page).count();
  const [previous, next] = [page.locator(".lightbox-prev"), page.locator(".lightbox-next")];
  await expect(previous).toBeDisabled();
  await next.click();
  await expect(position(page)).toHaveText(/^2 of /);
  await previous.click();
  await expect(position(page)).toHaveText(/^1 of /);
  await page.keyboard.press("ArrowRight");
  await expect(position(page)).toHaveText(/^2 of /);
  await page.keyboard.press("ArrowLeft");
  await expect(position(page)).toHaveText(/^1 of /);
  await page.keyboard.press("End");
  await expect(position(page)).toHaveText(`${count} of ${count}`);
  await expect(next).toBeDisabled();
  await page.keyboard.press("ArrowRight");
  await expect(position(page)).toHaveText(`${count} of ${count}`);
  await page.keyboard.press("Home");
  await expect(position(page)).toHaveText(/^1 of /);
});

test("keeps the photo in the address and returns the focus when closed", async ({ page }) => {
  await openPhoto(page);
  await page.keyboard.press("ArrowRight");
  await expect(page).toHaveURL(new RegExp(`#${await photos(page).nth(1).getAttribute("id")}$`));
  await page.keyboard.press("Escape");
  await expect(viewer(page)).toBeHidden();
  await expect(photos(page).nth(1)).toBeFocused();
  await expect(page).toHaveURL(/\/photography\/$/);
});

for (const [name, viewport] of [["phone", { width: 390, height: 800 }], ["desktop", { width: 1440, height: 800 }]]) {
  test(`shows the whole focus frame of every button (${name})`, async ({ page }) => {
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

test("closes without support for button commands", async ({ page }) => {
  await page.addInitScript(() => {
    delete HTMLButtonElement.prototype.command;
    addEventListener("DOMContentLoaded", () => document.querySelector(".lightbox-close").removeAttribute("command"));
  });
  await openPhoto(page);
  await page.locator(".lightbox-close").click();
  await expect(viewer(page)).toBeHidden();
});

test("opens although the large photo cannot be loaded", async ({ page }) => {
  await page.route("**/photography/optimized/**", (route) => route.abort());
  await openPhoto(page);
  await expect(page.locator(".lightbox-caption")).not.toHaveText("");
  await page.keyboard.press("Escape");
  await expect(viewer(page)).toBeHidden();
});

test("opens a linked photo, also when the address changes", async ({ page }) => {
  await page.goto(GALLERY);
  const ids = await photos(page).evaluateAll((all) => all.map(({ id }) => id));
  await page.goto(`${GALLERY}?linked#${ids[3]}`);
  await expect(position(page)).toHaveText(/^4 of /);
  await page.keyboard.press("Escape");
  await expect(viewer(page)).toBeHidden();
  await page.evaluate((id) => { location.hash = id; }, ids[5]);
  await expect(position(page)).toHaveText(/^6 of /);
});

test("page is not left covered when a link names no photo or the viewer fails to load", async ({ page }) => {
  await page.goto(`${GALLERY}#99999`);
  await expect(page.locator("html[data-opening-photo]")).toHaveCount(0);
  await page.route("**/lightbox.mjs*", (route) => route.abort());
  await page.goto(`${GALLERY}?blocked#99999`);
  await expect(page.locator("html[data-opening-photo]")).toHaveCount(0);
});

test("modified clicks keep their normal meaning", async ({ page }) => {
  await page.goto(GALLERY);
  const isHandled = await photos(page).first().evaluate((link) => {
    const click = new MouseEvent("click", { bubbles: true, cancelable: true, ctrlKey: true });
    addEventListener("click", (event) => { link.dataset.handled = event.defaultPrevented; event.preventDefault(); }, { once: true });
    link.dispatchEvent(click);
    return link.dataset.handled;
  });
  expect(isHandled).toBe("false");
  await expect(viewer(page)).toBeHidden();
});

for (const [name, viewport, controls] of [["portrait phone", { width: 390, height: 800 }, "below"], ["small window", { width: 600, height: 420 }, "below"], ["landscape phone", { width: 844, height: 390 }, "side"], ["desktop", { width: 1440, height: 800 }, "side"]]) {
  test(`photo fits the screen and no control covers it (${name})`, async ({ page }) => {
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

test("controls move when the window is resized", async ({ page, browser, browserName, isMobile }) => {
  skipWhereResizingHangs({ browser, browserName, isMobile });
  await page.setViewportSize({ width: 1440, height: 800 });
  await openPhoto(page);
  await page.setViewportSize({ width: 390, height: 800 });
  await expect(viewer(page)).toHaveAttribute("data-controls", "below");
});

test("page behind does not scroll", async ({ page }) => {
  await openPhoto(page);
  expect(await styleOf(page.locator("html"), "overflow-y")).toBe("hidden");
});

test("nothing fades in the gallery or while paging", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 800 });
  await openPhoto(page);
  const animated = await page.evaluate(() => [...document.querySelectorAll(".gallery *, #lightbox figure img, .lightbox-nav *")].filter((element) => {
    const { transitionProperty, transitionDuration, animationName } = getComputedStyle(element);
    const changesColors = transitionProperty.split(", ").every((property) => property.endsWith("-color"));
    return (transitionDuration !== "0s" && !changesColors) || animationName !== "none";
  }).length);
  expect(animated).toBe(0);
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
  const touch = (type, x, y) => client.send("Input.dispatchTouchEvent", { type, touchPoints: type === "touchEnd" ? [] : [{ x, y }] });
  await touch("touchStart", 320, 420);
  for (let x = 300; x >= 80; x -= 20) {
    await touch("touchMove", x, 420);
    await page.waitForTimeout(16);
  }
  await touch("touchEnd");
  await expect(position(page)).toHaveText(/^2 of /);

  await page.waitForTimeout(100);
  const photo = await box(shownImage(page));
  await touch("touchStart", 200, photo.top / 2);
  await touch("touchEnd");
  await expect(viewer(page)).toBeHidden();
});

test("canceled and short swipes do nothing", async ({ page }) => {
  await openPhoto(page);
  await viewer(page).evaluate((dialog) => {
    const pointer = (type, clientX) => dialog.dispatchEvent(new PointerEvent(type, { pointerType: "touch", isPrimary: true, clientX, clientY: 100 }));
    pointer("pointerdown", 300);
    pointer("pointercancel", 100);
    pointer("pointerup", 100);
    pointer("pointerdown", 300);
    pointer("pointerup", 270);
  });
  await expect(position(page)).toHaveText(/^1 of /);
});

test.describe("in posts", () => {
  test("shows the image without caption, address change or needless arrows", async ({ page }) => {
    await openPostImage(page);
    const image = page.locator(".post-image").first();
    await expect(shownImage(page)).toHaveAttribute("alt", await image.locator("img").getAttribute("alt"));
    await expect(viewer(page).locator("figcaption")).toHaveCount(0);
    expect(new URL(page.url()).hash).toBe("");
    const count = await page.locator(".post-image").count();
    expect(await page.locator(".lightbox-nav").evaluate(({ hidden }) => hidden)).toBe(count === 1);
    expect((await box(shownImage(page))).width).toBeLessThanOrEqual(Number(await image.getAttribute("data-width")));
  });

  test("zooms in and out with the button, the keyboard and a click", async ({ page }) => {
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

  test("zoom goes away when there is nothing to zoom", async ({ page, browser, browserName, isMobile }) => {
    skipWhereResizingHangs({ browser, browserName, isMobile });
    await page.setViewportSize({ width: 390, height: 800 });
    await openPostImage(page);
    const zoom = page.locator(".lightbox-zoom");
    await zoom.focus();
    const width = Number(await page.locator(".post-image").first().getAttribute("data-width"));
    // Playwright's WebKit sometimes takes seconds before it tells the page.
    const resized = page.evaluate(() => new Promise((resolve) => { addEventListener("resize", () => resolve(), { once: true }); }));
    await page.setViewportSize({ width: width + 400, height: 4000 });
    await resized;
    await expect(zoom).toBeHidden();
    await expect(page.locator(".lightbox-close")).toBeFocused();
  });
});

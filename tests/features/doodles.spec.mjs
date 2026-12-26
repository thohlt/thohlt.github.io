import { POST, box, expect, test } from "../helpers.mjs";
import { paths } from "../site.mjs";

const drawing = (page) => page.locator(".page-header .doodle");

// Points along the lines, and the lines of text they must not touch, on the screen.
const measure = (page) => page.evaluate(() => {
  const points = [...document.querySelectorAll(".doodle path")].flatMap((path) => {
    const matrix = path.getScreenCTM();
    const length = path.getTotalLength();
    return Array.from({ length: 101 }, (_, step) => {
      const point = path.getPointAtLength((length * step) / 100).matrixTransform(matrix);
      return { x: point.x, y: point.y };
    });
  });
  const texts = [...document.querySelectorAll(".page-header, .page-header :not(svg, svg *)")].flatMap(({ childNodes }) => [...childNodes]).flatMap((node) => {
    if (node.nodeType !== Node.TEXT_NODE || !node.data.trim()) return [];
    const range = document.createRange();
    range.selectNodeContents(node);
    return [...range.getClientRects()].map(({ left, right, top, bottom }) => ({ left, right, top, bottom }));
  });
  return { points, texts, width: document.documentElement.clientWidth };
});

for (const width of [360, 390, 820, 1440]) {
  test(`every page has a drawing that stays off the text and on the screen (${width}px)`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    for (const path of paths) {
      await page.goto(path);
      await page.evaluate(() => document.fonts.ready);
      await expect(drawing(page)).toBeVisible();
      const { points, texts, width: screen } = await measure(page);
      expect(points.length, path).toBeGreaterThan(0);
      expect(points.filter(({ x }) => x <= 0 || x >= screen), `points off the screen on ${path}`).toEqual([]);
      const covered = texts.filter(({ left, right, top, bottom }) => points.some(({ x, y }) => x > left && x < right && y > top && y < bottom));
      expect(covered, `text covered on ${path}`).toEqual([]);
    }
  });
}

test("drawing makes room for the title on very small screens", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await page.goto("/404.html");
  await expect(drawing(page)).toBeHidden();
});

test("drawing is decoration, hidden from screen readers and never in the way of a click", async ({ page }) => {
  await page.goto(POST);
  await expect(drawing(page)).toHaveAttribute("aria-hidden", "true");
  await expect(drawing(page)).toHaveCSS("pointer-events", "none");
});

test("sections have different drawings, in the color that marks their menu entry", async ({ page }) => {
  const seen = new Set();
  const sections = ["/blog/", "/photography/", "/uses/", "/favorites/"];
  for (const path of sections) {
    await page.goto(path);
    const [line, accent] = await page.evaluate(() => [
      getComputedStyle(document.querySelector('.menu [aria-current="page"]')).borderBottomColor,
      getComputedStyle(document.querySelector(".doodle .accent")).stroke,
    ]);
    expect(accent).toBe(line);
    seen.add(await drawing(page).locator("path").first().getAttribute("d"));
  }
  expect(seen.size).toBe(sections.length);
});

for (const path of ["/uses/", "/favorites/"]) {
  test(`small drawings beside the headings of ${path} are decoration and leave the text free`, async ({ page }) => {
    await page.goto(path);
    const sketches = page.locator(".sketch");
    await expect(sketches).toHaveCount(await page.locator(".prose > h2").count());
    for (let index = 0; index < await sketches.count(); index += 1) {
      const sketch = sketches.nth(index);
      await expect(sketch).toHaveAttribute("aria-hidden", "true");
      await expect(sketch).toHaveCSS("pointer-events", "none");
      const { left, bottom } = await box(sketch);
      const heading = await page.locator(".prose > h2").nth(index).evaluate((element) => {
        const range = document.createRange();
        range.selectNodeContents(element);
        return range.getBoundingClientRect().right;
      });
      expect(left).toBeGreaterThan(heading);
      expect(bottom).toBeLessThanOrEqual((await box(page.locator(".prose table").nth(index))).top);
    }
  });
}

for (const path of ["/uses/", "/favorites/"]) {
  test(`small drawings of ${path} start when the one in the header is complete`, async ({ page }) => {
    await page.goto(path);
    const [end, start] = await page.evaluate(() => {
      const seconds = (value) => parseFloat(value.split(", ")[0]);
      const strokes = (selector) => [...document.querySelectorAll(selector)].map((stroke) => getComputedStyle(stroke));
      return [
        Math.max(...strokes(".doodle path").map(({ animationDelay, animationDuration }) => seconds(animationDelay) + seconds(animationDuration))),
        Math.min(...strokes(".sketch path").map(({ animationDelay }) => seconds(animationDelay))),
      ];
    });
    expect(start).toBeGreaterThanOrEqual(end);
    expect(start - end).toBeLessThan(0.6);
  });
}

test("small drawings further down appear and disappear with the scrolling", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 700 });
  await page.goto("/uses/");
  test.skip(!(await page.evaluate(() => CSS.supports("animation-timeline: view()"))), "draws all of them at the start in this browser");
  await page.evaluate(() => document.getAnimations().forEach((animation) => animation.timeline === document.timeline && animation.finish()));
  const stroke = page.locator(".sketch").last().locator("path").first();
  await expect(stroke).toHaveCSS("opacity", "0");
  await page.locator(".sketch").last().evaluate((sketch) => sketch.scrollIntoView({ block: "center" }));
  await expect(stroke).toHaveCSS("opacity", "1");
  await expect(stroke).toHaveCSS("stroke-dashoffset", /^0(px|%)?$/);
  // Half drawn on the way in, which Firefox once left out.
  await page.locator(".sketch").last().evaluate((sketch) => scrollBy(0, sketch.getBoundingClientRect().bottom - innerHeight));
  await expect(stroke).toHaveCSS("stroke-dashoffset", /^0\.\d+(px)?$/);
  await page.evaluate(() => scrollTo(0, 0));
  await expect(stroke).toHaveCSS("opacity", "0");
});

test("underlines of the headings vary, and no two alike follow each other", async ({ page }) => {
  const seen = new Set();
  for (const path of paths) {
    await page.goto(path);
    const lines = await page.locator(":is(.prose, .preview) > h2 > a").evaluateAll((links) => links.map((link) => {
      const style = getComputedStyle(link, "::after");
      return style.getPropertyValue("mask-image") || style.getPropertyValue("-webkit-mask-image");
    }));
    expect(lines.filter((line) => !line.includes("svg"))).toEqual([]);
    expect(lines.filter((line, index) => line === lines[index - 1]), path).toEqual([]);
    for (const line of lines) seen.add(line);
  }
  expect(seen.size).toBeGreaterThanOrEqual(6);
});

test("strokes are drawn one after the other", async ({ page }) => {
  for (const path of paths) {
    await page.goto(path);
    const starts = await drawing(page).locator("path").evaluateAll((strokes) => strokes.map((stroke) => parseFloat(getComputedStyle(stroke).animationDelay)));
    expect(starts, path).toEqual([...new Set(starts)].sort((a, b) => a - b));
  }
});

test("drawing is complete at once with reduced motion", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  await expect(drawing(page).locator("path").first()).toHaveCSS("stroke-dasharray", "none");
});

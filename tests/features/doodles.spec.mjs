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

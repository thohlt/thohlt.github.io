import type { Locator, Page } from "@playwright/test";
import { POST, box, deviceFor, expect, styleOf, test } from "../helpers.ts";
import { paths } from "../site.ts";

const drawing = (page: Page): Locator => page.locator(".page-header .doodle");
const line = (page: Page): Locator => page.locator(".page-header .title-line");

interface Measures {
  points: { x: number; y: number }[];
  texts: { left: number; right: number; top: number; bottom: number }[];
  width: number;
}

// Points along the lines, and the lines of text they must not touch, on the screen.
const measure = (page: Page): Promise<Measures> => page.evaluate(() => {
  const points = [...document.querySelectorAll(".page-header path")].flatMap((path) => {
    if (!(path instanceof SVGPathElement) || !path.ownerSVGElement || path.getClientRects().length === 0) return [];
    const { left } = path.ownerSVGElement.getBoundingClientRect();
    const matrix = path.getScreenCTM() ?? undefined;
    const length = path.getTotalLength();
    return Array.from({ length: 401 }, (_, step) => {
      const point = path.getPointAtLength((length * step) / 400).matrixTransform(matrix);
      return { x: point.x, y: point.y };
    }).filter(({ x }) => x >= left);
  });
  const texts = [...document.querySelectorAll(".page-header, .page-header :not(svg, svg *)")].flatMap(({ childNodes }) => [...childNodes]).flatMap((node) => {
    if (!(node instanceof Text) || node.data.trim() === "") return [];
    const range = document.createRange();
    range.selectNodeContents(node);
    return [...range.getClientRects()].map(({ left, right, top, bottom }) => ({ left, right, top, bottom }));
  });
  return { points, texts, width: document.documentElement.clientWidth };
});

for (const path of paths) {
  test(`${path} has a drawn header that stays off the text and on the screen at every width @desktop`, async ({ page }) => {
    for (const width of [320, 360, 390, 820, 1440]) {
      await page.setViewportSize({ width, height: 800 });
      await page.goto(path);
      await page.evaluate(() => document.fonts.ready);
      await expect(line(page)).toBeVisible();
      await expect(page.locator(".page-header .doodle:visible")).toHaveCount(Number(width >= 360));
      const { points, texts, width: screen } = await measure(page);
      expect(screen).toBe(width);
      expect(points.length, `${width}px`).toBeGreaterThan(0);
      expect(points.filter(({ x }) => x <= 0 || x >= screen), `points off the screen at ${width}px`).toEqual([]);
      const covered = texts.filter(({ left, right, top, bottom }) => points.some(({ x, y }) => x > left && x < right && y > top && y < bottom));
      expect(covered, `text covered at ${width}px`).toEqual([]);
    }
  });
}

type Point = Record<"x" | "y", number>;

const endsOf = (path: Locator): Promise<readonly [Point, Point]> => path.evaluate((element: SVGPathElement) => {
  const pointAt = (length: number): Point => {
    const { x, y } = element.getPointAtLength(length).matrixTransform(element.getScreenCTM() ?? undefined);
    return { x, y };
  };
  return [pointAt(0), pointAt(element.getTotalLength())] as const;
});

for (const width of [320, 390, 820, 1440, 2560]) {
  test(`line under the title reaches from its start to the drawing (${width}px) ${deviceFor({ width })}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await page.goto("/uses/");
    const header = await box(page.locator(".page-header"));
    const [start, end] = await endsOf(line(page).locator("path"));
    // On small screens there is no drawing.
    const [next] = await drawing(page).isVisible() ? await endsOf(drawing(page).locator("path").first()) : [{ x: header.right, y: end.y }];
    expect((await box(line(page))).left).toBeCloseTo(header.left, 0);
    expect(start.x).toBeLessThanOrEqual(header.left);
    expect(Math.abs(end.x - next.x)).toBeLessThan(4);
    expect(Math.abs(end.y - next.y)).toBeLessThan(0.5);
  });
}

for (const width of [390, 1440]) {
  test(`line is close enough to the title to underline it (${width}px) ${deviceFor({ width })}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await page.goto("/uses/");
    const { bottom, height } = await box(page.locator("h1"));
    const stroke = await box(line(page).locator("path"));
    expect(stroke.bottom - bottom).toBeGreaterThan(0);
    expect(stroke.bottom - bottom).toBeLessThan(height / 2);
  });
}

test("drawing makes room for the title on very small screens @phone", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await page.goto("/404.html");
  await expect(drawing(page)).toBeHidden();
});

test("drawing is decoration, hidden from screen readers and never in the way of a click", async ({ page }) => {
  await page.goto(POST);
  for (const part of [line(page), drawing(page)]) {
    await expect(part).toHaveAttribute("aria-hidden", "true");
    await expect(part).toHaveCSS("pointer-events", "none");
  }
});

test("sections have different drawings, in the color that marks their menu entry", async ({ page }) => {
  const seen = new Set();
  const sections = ["/blog/", "/photography/", "/uses/", "/favorites/"];
  for (const path of sections) {
    await page.goto(path);
    const mark = await styleOf(page.locator('.menu [aria-current="page"]'), "border-bottom-color");
    expect(await styleOf(drawing(page).locator(".accent").first(), "stroke")).toBe(mark);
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
      const seconds = (value: string): number => Number.parseFloat(value);
      const strokes = (selector: string): CSSStyleDeclaration[] => [...document.querySelectorAll(selector)].map((stroke) => getComputedStyle(stroke));
      return [
        Math.max(...strokes(".doodle path").map(({ animationDelay, animationDuration }) => seconds(animationDelay) + seconds(animationDuration))),
        Math.min(...strokes(".sketch path").map(({ animationDelay }) => seconds(animationDelay))),
      ];
    });
    expect(start).toBeGreaterThanOrEqual(end);
    expect(start - end).toBeLessThan(0.6);
  });
}

test("small drawings further down appear and disappear with the scrolling @phone", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 700 });
  await page.goto("/uses/");
  test.skip(!(await page.evaluate(() => CSS.supports("animation-timeline: view()"))), "draws all of them at the start in this browser");
  await page.evaluate(() => { for (const animation of document.getAnimations()) if (animation.timeline === document.timeline) animation.finish(); });
  const stroke = page.locator(".sketch").last().locator("path").first();
  await expect(stroke).toHaveCSS("opacity", "0");
  await page.locator(".sketch").last().evaluate((sketch) => { sketch.scrollIntoView({ block: "center" }); });
  await expect(stroke).toHaveCSS("opacity", "1");
  await expect(stroke).toHaveCSS("stroke-dashoffset", /^0(px|%)?$/u);
  // Half drawn on the way in, which Firefox once left out.
  await page.locator(".sketch").last().evaluate((sketch) => { scrollBy(0, sketch.getBoundingClientRect().bottom - innerHeight); });
  await expect(stroke).toHaveCSS("stroke-dashoffset", /^0\.\d+(px)?$/u);
  await page.evaluate(() => { scrollTo(0, 0); });
  await expect(stroke).toHaveCSS("opacity", "0");
});

test("underlines of the headings vary, and no two alike follow each other @desktop", async ({ page }) => {
  const seen = new Set();
  for (const path of paths) {
    await page.goto(path);
    const lines = await page.locator(":is(.prose, .preview) > h2 > a").evaluateAll((links) => links.map((link) => {
      const style = getComputedStyle(link, "::after");
      return style.getPropertyValue("mask-image") + style.getPropertyValue("-webkit-mask-image");
    }));
    expect(lines.filter((underline) => !underline.includes("svg"))).toEqual([]);
    expect(lines.filter((underline, index) => underline === lines[index - 1]), path).toEqual([]);
    for (const underline of lines) seen.add(underline);
  }
  expect(seen.size).toBeGreaterThanOrEqual(6);
});

test("drawing is complete at once with reduced motion", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  await expect(line(page)).toHaveCSS("clip-path", "none");
  await expect(drawing(page).locator("path").first()).toHaveCSS("stroke-dasharray", "none");
});

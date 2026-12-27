import type { Page } from "@playwright/test";
import { POST, box, defined, deviceFor, expect, styleOf, test } from "../helpers.ts";
import { paths } from "../site.ts";

const WIDTHS = [320, 390, 820, 1440, 2560];

interface Standing {
  left: number;
  right: number;
  top: number;
  foot: number;
  ground: number;
}

interface Measures {
  points: { x: number; y: number }[];
  standing: Standing[];
  width: number;
}

// The line on the screen, and where the trees and the flag stand.
const measure = (page: Page): Promise<Measures> => page.locator(".ground path:last-child").evaluate((line: SVGPathElement) => {
  const matrix = line.getScreenCTM() ?? undefined;
  const length = line.getTotalLength();
  const points = Array.from({ length: 2001 }, (_, step) => {
    const { x, y } = line.getPointAtLength((length * step) / 2000).matrixTransform(matrix);
    return { x, y };
  });
  const standing = [...document.querySelectorAll(".tree, .flag")].filter((drawing) => drawing.getClientRects().length > 0).map((drawing) => {
    const stem = drawing.querySelector("path");
    const foot = stem?.getPointAtLength(0).matrixTransform(stem.getScreenCTM() ?? undefined) ?? new DOMPoint(Number.NaN, Number.NaN);
    const { left, right, top } = drawing.getBoundingClientRect();
    return { left, right, top, foot: foot.y, ground: points.find(({ x }) => x >= foot.x)?.y ?? Number.NaN };
  });
  return { points, standing, width: document.documentElement.clientWidth };
});

for (const width of WIDTHS) {
  const device = deviceFor({ width });

  test(`footer rises from the left to the right edge of the screen (${width}px) ${device}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await page.goto("/uses/");
    const { points, width: screen } = await measure(page);
    const { top: footer } = await box(page.locator(".site-footer"));
    const [start, end] = [defined(points[0]), defined(points[points.length - 1])];
    expect(start.x).toBeCloseTo(0, 0);
    expect(end.x).toBeCloseTo(screen, 0);
    expect(Math.abs(start.y - footer)).toBeLessThan(1);
    expect(start.y - end.y).toBeGreaterThan(40);
    expect(start.y - end.y).toBeLessThan(180);
  });

  for (const path of ["/uses/", POST]) {
    test(`trees and the flag stand on the slope above the column of ${path} (${width}px) ${device}`, async ({ page }) => {
      await page.setViewportSize({ width, height: 800 });
      await page.goto(path);
      const { standing } = await measure(page);
      const column = await box(page.locator(".site-footer .container"));
      expect(standing).toHaveLength(width < 640 ? 4 : 5);
      for (const { left, right, foot, ground } of standing) {
        expect(left).toBeGreaterThan(column.left);
        expect(right).toBeLessThan(column.right + 1);
        expect(foot - ground).toBeGreaterThan(0);
        expect(foot - ground).toBeLessThan(8);
      }
    });
  }
}

for (const path of paths) {
  test(`${path} ends well above the slope of the footer at every width @desktop`, async ({ page }) => {
    for (const width of WIDTHS) {
      await page.setViewportSize({ width, height: 800 });
      await page.goto(path);
      const { points, standing } = await measure(page);
      const top = Math.min(...points.map(({ y }) => y), ...standing.map((drawing) => drawing.top));
      const { bottom } = await box(page.locator("main > :last-child"));
      expect(top - bottom, `${width}px`).toBeGreaterThan(48);
    }
  });
}

test("slope is decoration, hidden from screen readers and never in the way of a click", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator(".slope")).toHaveAttribute("aria-hidden", "true");
  await expect(page.locator(".slope")).toHaveCSS("pointer-events", "none");
});

test("slope has the color of the footer, and the flag that of the current menu entry", async ({ page }) => {
  for (const colorScheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme });
    await page.goto("/uses/");
    expect(await styleOf(page.locator(".earth").first(), "fill")).toBe(await styleOf(page.locator(".site-footer"), "background-color"));
    expect(await styleOf(page.locator(".flag .accent").first(), "stroke")).toBe(await styleOf(page.locator('.menu [aria-current="page"]'), "border-bottom-color"));
  }
});

test("contact icons have their own row at the end of the footer", async ({ page }) => {
  await page.goto("/");
  const links = await box(page.locator(".site-footer .links").first());
  const social = await box(page.locator(".site-footer .social"));
  expect(social.top).toBeGreaterThan(links.bottom);
  expect(social.right).toBeCloseTo((await box(page.locator(".site-footer .container"))).right, 0);
});

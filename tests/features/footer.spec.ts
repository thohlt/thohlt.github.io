import type { Page } from "@playwright/test";
import { POST, box, deviceFor, expect, test } from "../helpers.ts";
import { paths } from "../site.ts";

const WIDTHS = [320, 390, 820, 1440, 2560];

// The line on the screen, and where the trees and the flag stand.
const measure = (page: Page) => page.evaluate(() => {
  const line = document.querySelector<SVGPathElement>(".ground path:last-child")!;
  const matrix = line.getScreenCTM()!;
  const length = line.getTotalLength();
  const points = Array.from({ length: 2001 }, (_, step) => {
    const { x, y } = line.getPointAtLength((length * step) / 2000).matrixTransform(matrix);
    return { x, y };
  });
  const standing = [...document.querySelectorAll(".tree, .flag")].filter((drawing) => drawing.getClientRects().length).map((drawing) => {
    const stem = drawing.querySelector("path")!;
    const foot = stem.getPointAtLength(0).matrixTransform(stem.getScreenCTM()!);
    const { left, right, top } = drawing.getBoundingClientRect();
    return { left, right, top, foot: foot.y, ground: points.find(({ x }) => x >= foot.x)!.y };
  });
  const { left, right } = document.querySelector(".site-footer .container")!.getBoundingClientRect();
  return { points, standing, column: { left, right }, footer: document.querySelector(".site-footer")!.getBoundingClientRect().top, width: document.documentElement.clientWidth };
});

for (const width of WIDTHS) {
  const device = deviceFor({ width });

  test(`footer rises from the left to the right edge of the screen (${width}px) ${device}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await page.goto("/uses/");
    const { points, footer, width: screen } = await measure(page);
    const [start, end] = [points[0]!, points[points.length - 1]!];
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
      const { standing, column } = await measure(page);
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
    const colors = await page.evaluate(() => {
      const style = (selector: string) => getComputedStyle(document.querySelector(selector)!);
      return {
        earth: style(".earth").fill,
        footer: style(".site-footer").backgroundColor,
        flag: style(".flag .accent").stroke,
        mark: style('.menu [aria-current="page"]').borderBottomColor,
      };
    });
    expect(colors.earth).toBe(colors.footer);
    expect(colors.flag).toBe(colors.mark);
  }
});

test("contact icons have their own row at the end of the footer", async ({ page }) => {
  await page.goto("/");
  const links = await box(page.locator(".site-footer .links").first());
  const social = await box(page.locator(".site-footer .social"));
  expect(social.top).toBeGreaterThan(links.bottom);
  expect(social.right).toBeCloseTo((await box(page.locator(".site-footer .container"))).right, 0);
});

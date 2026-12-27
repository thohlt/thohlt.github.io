import type { Page } from "@playwright/test";
import { expect, test } from "@playwright/test";
import { attributeOf } from "./helpers.ts";
import { paths } from "./site.ts";

test.skip(() => test.info().project.name !== "chrome-desktop", "the metadata is the same in every browser");

const readMetadata = async (page: Page): Promise<Record<"title" | "description", string>> => ({
  title: await page.title(),
  description: await attributeOf(page.locator('meta[name="description"]'), "content"),
});

for (const path of paths.filter((candidate) => candidate !== "/404.html")) {
  test(`${path} has complete metadata`, async ({ page, request }) => {
    await page.goto(path);
    const { title, description } = await readMetadata(page);
    expect(title.trim()).not.toBe("");
    expect(description.trim()).not.toBe("");
    await expect(page.locator("h1")).toHaveCount(1);
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", new URL(path, page.url()).href);
    for (const structuredData of await page.locator('script[type="application/ld+json"]').allTextContents()) {
      expect(JSON.parse(structuredData)).toMatchObject({ "@context": "https://schema.org" });
    }
    const image = await attributeOf(page.locator('meta[property="og:image"]'), "content");
    expect((await request.get(image)).status()).toBe(200);
  });
}

test("titles and descriptions are unique", async ({ page }) => {
  const seen: Record<"title" | "description", string[]> = { title: [], description: [] };
  for (const path of paths.filter((candidate) => !/\/page\/|404/u.test(candidate))) {
    await page.goto(path);
    const metadata = await readMetadata(page);
    for (const key of ["title", "description"] as const) seen[key].push(metadata[key]);
  }
  for (const values of Object.values(seen)) expect(values).toEqual([...new Set(values)]);
});

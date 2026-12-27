import { expect, test } from "../helpers.mjs";

test("unknown page names the address and suggests a search for its words @desktop", async ({ page }) => {
  const notFound = await (await page.request.get("/404.html")).text();
  await page.route("**/blog/custom-email-domian.html", (route) => route.fulfill({ status: 404, contentType: "text/html", body: notFound }));
  await page.goto("/blog/custom-email-domian.html");
  await expect(page.locator("#requested-path")).toHaveText("/blog/custom-email-domian.html");
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", "noindex");
  const link = page.locator("#search-link");
  await expect(link).toHaveText("search for “custom email domian”");
  await link.click();
  await expect(page.locator(".search-results a").first()).toHaveAttribute("href", /custom-email-domain/);
});

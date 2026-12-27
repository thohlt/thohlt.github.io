import { expect, test } from "../helpers.ts";

for (const [path, id] of [["/", "latest-post"], ["/", "recent-photos"], ["/uses/", "software"], ["/favorites/", "anime"]] as const) {
  test(`heading ${id} on ${path} links to itself and lights up @desktop`, async ({ page }) => {
    await page.goto(path);
    const heading = page.locator(`h2#${id}`);
    await heading.locator("a").click();
    await expect(page).toHaveURL(new RegExp(`${path}#${id}$`, "u"));
    await expect(heading).toHaveCSS("animation-name", "target-highlight");
  });
}

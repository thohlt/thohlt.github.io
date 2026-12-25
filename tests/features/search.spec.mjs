import { POST, expect, test } from "../helpers.mjs";

const input = (page) => page.locator("#search-input");
const results = (page) => page.locator(".search-results > li");
const status = (page) => page.locator(".search-status");

test("finds a post despite a typo and marks the match", async ({ page }) => {
  await page.goto("/search/");
  await input(page).fill("privcy");
  await expect(page.locator(".search-results")).toContainText(/privacy/i);
  await expect(page.locator(".search-results mark").first()).toHaveText(/privacy/i);
});

test("best match comes first, with its type, title and description", async ({ page }) => {
  await page.goto("/search/");
  await input(page).fill("NixOS LUKS");
  const first = results(page).first();
  await expect(first.locator(".search-kind")).toHaveText("Blog post");
  await expect(first.locator("h2 a")).toHaveAttribute("href", new RegExp(`${POST}$`));
  await expect(first.locator("p").first()).toContainText("disk encryption");
  await expect(status(page)).toHaveText(/^\d+ results? for “NixOS LUKS”, best match first$/);
});

test("results contain every word of the query", async ({ page }) => {
  await page.goto("/search/");
  await input(page).fill("NixOS");
  await expect(results(page).first()).toBeVisible();
  const withOneWord = await results(page).count();
  await input(page).fill("NixOS LUKS");
  await expect(status(page)).toContainText("LUKS");
  expect(await results(page).count()).toBeLessThan(withOneWord);
});

const FINDS = [
  { query: "emial", page: "/blog/custom-email-domain/", what: "swapped letters" },
  { query: "nixos instalation", page: POST, what: "a typo in one of several words" },
  { query: "encrypted", page: POST, what: "another ending" },
  { query: "nix os", page: POST, what: "a word written apart" },
  { query: "springboot", page: "/blog/e2e-testing-spring-boot-applications/", what: "words written together" },
  { query: "springbo", page: "/blog/e2e-testing-spring-boot-applications/", what: "the beginning of words written together" },
  { query: "what is luks", page: POST, what: "a question" },
  { query: "sprngboot", page: "/blog/e2e-testing-spring-boot-applications/", what: "a typo in words written together" },
  { query: "what's luks", page: POST, what: "a question with an apostrophe" },
  { query: "claude c", page: "/blog/claude-is-shockingly-competent/", what: "the first letter of the next word" },
  { query: "installations", page: POST, what: "a long ending" },
  { query: "AMD", page: "[^/]/", what: "a word from a table" },
  { query: "board", page: "[^/]/", what: "the end of a longer word" },
  { query: "mail", page: "/blog/custom-email-domain/", what: "a synonym" },
  { query: "cryptsetup", page: POST, what: "a word from a code block" },
  { query: "Zürich", page: "/photography/", what: "a photo caption, whatever the accents" },
];

for (const { query, page: path, what } of FINDS) {
  test(`${what} finds the right page first: ${query}`, async ({ page }) => {
    await page.goto("/search/");
    await input(page).fill(query);
    await expect(results(page).first().locator("h2 a")).toHaveAttribute("href", new RegExp(`${path}$`));
    await expect(results(page).first().locator("mark").first()).toBeVisible();
  });
}

test("unrelated words find nothing", async ({ page }) => {
  await page.goto("/search/");
  for (const word of ["chess", "guitar", "volcano"]) {
    await input(page).fill(word);
    await expect(status(page)).toHaveText(`Nothing found for “${word}”. Try a shorter or different word.`);
  }
});

test("common words are searched when there are no others", async ({ page }) => {
  await page.goto("/search/");
  await input(page).fill("the");
  await expect(results(page).first().locator("mark").first()).toHaveText(/^the$/i);
});

test("says when results are only similar", async ({ page }) => {
  await page.goto("/search/");
  await input(page).fill("nixso");
  await expect(status(page)).toHaveText(/^No exact match for “nixso”\. \d+ results? with similar words, best match first$/);
});

test("shows pages with some of the words when none has all", async ({ page }) => {
  await page.goto("/search/");
  await input(page).fill("nixos volcano");
  await expect(status(page)).toHaveText(/^No page has all words of “nixos volcano”\. \d+ results? with some of them, best match first$/);
  await expect(results(page).first().locator("h2 a")).toHaveAttribute("href", new RegExp(`${POST}$`));
});

test("the search page does not find itself", async ({ page }) => {
  await page.goto("/search/");
  await input(page).fill("search");
  await expect(results(page).first()).toBeVisible();
  await expect(page.locator('.search-results a[href$="/search/"]')).toHaveCount(0);
});

test("long names from code do not widen the page", async ({ page }) => {
  await page.goto("/search/");
  await input(page).fill("assertions");
  await expect(page.locator(".search-excerpt")).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
});

test("a match in the text only shows an excerpt", async ({ page }) => {
  await page.goto("/search/");
  await input(page).fill("cookies");
  await expect(page.locator(".search-excerpt mark").first()).toHaveText(/cookies/i);
  await expect(page.locator(".search-kind").first()).toHaveText("Page");
});

test("the excerpt shows the word that the title does not", async ({ page }) => {
  await page.goto("/search/");
  await input(page).fill("claude java");
  await expect(results(page).first().locator("h2")).toContainText("Claude");
  await expect(page.locator(".search-excerpt").first()).toContainText(/java/i);
});

test("says when nothing is found, and clears with the field", async ({ page }) => {
  await page.goto("/search/");
  await input(page).fill("qqqqzzzz");
  await expect(status(page)).toHaveText("Nothing found for “qqqqzzzz”. Try a shorter or different word.");
  await expect(results(page)).toHaveCount(0);
  await input(page).fill("");
  await expect(status(page)).toHaveText("");
  expect(new URL(page.url()).search).toBe("");
});

test("query is kept in the address and restored from it", async ({ page }) => {
  await page.goto("/search/");
  await input(page).fill("custom email");
  await expect(results(page).first()).toBeVisible();
  expect(new URL(page.url()).searchParams.get("q")).toBe("custom email");
  await page.reload();
  await expect(input(page)).toHaveValue("custom email");
  await expect(results(page).first()).toBeVisible();
});

test("text typed while the search still loads is kept", async ({ page }) => {
  let finishLoading;
  const loaded = new Promise((resolve) => { finishLoading = resolve; });
  await page.route("**/search_index*", async (route) => {
    await loaded;
    await route.continue();
  });
  await page.goto("/search/", { waitUntil: "domcontentloaded" });
  await input(page).type("privacy");
  finishLoading();
  await expect(results(page).first()).toBeVisible();
  await expect(input(page)).toHaveValue("privacy");
});

test("Enter moves to the first result", async ({ page }) => {
  await page.goto("/search/?q=email");
  await expect(results(page).first()).toBeVisible();
  await input(page).press("Enter");
  await expect(results(page).first().locator("a")).toBeFocused();
  await expect(page).toHaveURL(/\/search\/\?q=email$/);
});

test("query markup is shown as text", async ({ page }) => {
  await page.goto(`/search/?q=${encodeURIComponent("<img src=x onerror=alert(1)>")}`);
  await expect(status(page)).toContainText("<img src=x onerror=alert(1)>");
  await expect(page.locator(".search img")).toHaveCount(0);
});

test("footer stays below the fold while results load", async ({ page }) => {
  await page.route("**/search_index*", () => {});
  await page.goto("/search/?q=email", { waitUntil: "domcontentloaded" });
  const top = await page.locator(".site-footer").evaluate((footer) => footer.getBoundingClientRect().top);
  expect(top).toBeGreaterThanOrEqual(await page.evaluate(() => innerHeight));
});

test.describe("slash key", () => {
  test("opens the search from any page and focuses the field", async ({ page }) => {
    // Safari 15 ignores a navigation in the same moment as the load event.
    await page.goto("/blog/", { waitUntil: "networkidle" });
    await page.keyboard.press("/");
    await expect(page).toHaveURL(/\/search\/$/);
    await page.locator("h1").click();
    await page.keyboard.press("/");
    await expect(input(page)).toBeFocused();
    await expect(input(page)).toHaveValue("");
  });

  test("types a slash in the field and leaves shortcuts alone", async ({ page }) => {
    await page.goto("/search/");
    await input(page).focus();
    await page.keyboard.type("a/b");
    await expect(input(page)).toHaveValue("a/b");

    await page.goto("/blog/");
    await page.keyboard.press("Control+/");
    await expect(page).toHaveURL(/\/blog\/$/);
  });
});

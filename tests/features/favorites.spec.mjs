import { box, expect, test } from "../helpers.mjs";

const tickets = (page) => page.locator(".ticket");

test("lists movies, TV series and anime as tickets with a name and years", async ({ page }) => {
  await page.goto("/favorites/");
  await expect(page.locator(".favorites h2")).toHaveText(["Movies", "TV series", "Anime"]);
  const problems = await tickets(page).evaluateAll((all) => all.filter((ticket) => !(
    ticket.querySelector("strong").textContent.trim()
    && /^\d{4}(–(\d{4})?)?$/.test(ticket.querySelector(".ticket-years").textContent)
  )).map(({ textContent }) => textContent.trim()));
  expect(problems).toEqual([]);
});

test("every ticket has a color, and the years change theirs in dark mode", async ({ page }) => {
  const yearColors = () => page.locator(".ticket-years").evaluateAll((all) => all.map((years) => getComputedStyle(years).color));
  await page.emulateMedia({ colorScheme: "light" });
  await page.goto("/favorites/");
  const light = await yearColors();
  await page.emulateMedia({ colorScheme: "dark" });
  await expect.poll(async () => (await yearColors()).filter((color, index) => color === light[index])).toEqual([]);
  const backgrounds = await page.locator(".ticket, .ticket-stub").evaluateAll((all) => all.map((element) => getComputedStyle(element).backgroundColor));
  expect(backgrounds).not.toContain("rgba(0, 0, 0, 0)");
});

test("only the name and years are read out, not the made-up ticket details", async ({ page }) => {
  await page.goto("/favorites/");
  const readOut = await tickets(page).evaluateAll((all) => all.map((ticket) => [...ticket.children].filter((child) => child.getAttribute("aria-hidden") !== "true").map(({ className, tagName }) => className || tagName)));
  for (const parts of readOut) expect(parts).toEqual(["STRONG", "ticket-years"]);
});

test("tickets next to each other differ in color, edge, seat and barcode", async ({ page }) => {
  await page.goto("/favorites/");
  const looks = await tickets(page).evaluateAll((all) => all.map((ticket) => [
    ...ticket.classList,
    ticket.querySelector(".ticket-show").textContent + ticket.querySelector(".ticket-seat").textContent,
    ticket.querySelector("path").getAttribute("d"),
  ]));
  for (const [index, look] of looks.slice(1).entries()) {
    expect(look.slice(1).filter((detail) => looks[index].includes(detail))).toEqual([]);
  }
});

test("the name stays between the stub and the barcode on a small phone", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await page.goto("/favorites/");
  const count = await tickets(page).count();
  for (let index = 0; index < count; index += 1) {
    const ticket = tickets(page).nth(index);
    const [stub, name, years, code] = await Promise.all([".ticket-stub", "strong", ".ticket-years", ".ticket-code"].map((part) => box(ticket.locator(part))));
    for (const { left, right } of [name, years]) {
      expect(left).toBeGreaterThanOrEqual(stub.right);
      expect(right).toBeLessThanOrEqual(code.left);
    }
  }
});

test("a very long name keeps its distance from the edges of the ticket", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await page.goto("/favorites/");
  const ticket = tickets(page).first();
  await ticket.locator("strong").evaluate((name) => {
    name.textContent = "A very long name ".repeat(8);
  });
  const [edge, years, seat] = [await box(ticket), await box(ticket.locator(".ticket-years")), await box(ticket.locator(".ticket-seat"))];
  expect(years.top - edge.top).toBeGreaterThanOrEqual(8);
  expect(edge.bottom - seat.bottom).toBeGreaterThanOrEqual(8);
});

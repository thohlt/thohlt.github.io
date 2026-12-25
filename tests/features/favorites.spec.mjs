import { box, expect, test } from "../helpers.mjs";

const tickets = (page) => page.locator(".ticket");

test("lists movies, TV series and anime as tickets with a name, years and a picture", async ({ page }) => {
  await page.goto("/favorites/");
  await expect(page.locator(".favorites h2")).toHaveText(["Movies", "TV series", "Anime"]);
  const problems = await tickets(page).evaluateAll((all) => all.filter((ticket) => !(
    ticket.querySelector("strong").textContent.trim()
    && /^\d{4}(–(\d{4})?)?$/.test(ticket.querySelector(".ticket-years").textContent)
    && ticket.querySelector("svg").childElementCount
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

test("tickets next to each other differ in color and picture", async ({ page }) => {
  await page.goto("/favorites/");
  const colors = await page.locator(".favorites ul").evaluateAll((lists) => lists.map((list) => [...list.children].map(({ className }) => className)));
  for (const list of colors) expect(list.filter((color, index) => color === list[index - 1])).toEqual([]);
  const pictures = await page.locator(".ticket svg").evaluateAll((all) => all.map(({ innerHTML }) => innerHTML));
  expect(pictures.filter((picture, index) => picture === pictures[index - 1])).toEqual([]);
});

test("the name stays between the picture and the years on a small phone", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await page.goto("/favorites/");
  const count = await tickets(page).count();
  for (let index = 0; index < count; index += 1) {
    const ticket = tickets(page).nth(index);
    const [stub, name, years] = [await box(ticket.locator(".ticket-stub")), await box(ticket.locator("strong")), await box(ticket.locator(".ticket-years"))];
    expect(name.left).toBeGreaterThanOrEqual(stub.right);
    expect(name.right).toBeLessThanOrEqual(years.left);
    expect(years.right).toBeLessThan((await box(ticket)).right + 1);
  }
});

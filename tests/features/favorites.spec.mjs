import { box, expect, styleOf, test } from "../helpers.mjs";

const tickets = (page) => page.locator(".ticket");

test("lists movies, TV series and anime as tickets with a name, years and a logo", async ({ page }) => {
  await page.goto("/favorites/");
  await expect(page.locator(".favorites h2")).toHaveText(["Movies", "TV series", "Anime"]);
  const problems = await tickets(page).evaluateAll((all) => all.filter((ticket) => !(
    ticket.querySelector("strong").textContent.trim()
    && /^\d{4}(–(\d{4})?)?$/.test(ticket.querySelector(".ticket-years").textContent)
    && ticket.querySelector("svg").childElementCount
  )).map(({ textContent }) => textContent.trim()));
  expect(problems).toEqual([]);
});

test("every ticket has a color, in light and dark mode", async ({ page }) => {
  const stubColors = () => page.locator(".ticket-stub").evaluateAll((all) => all.map((stub) => getComputedStyle(stub).backgroundColor));
  await page.emulateMedia({ colorScheme: "light" });
  await page.goto("/favorites/");
  const light = await stubColors();
  await page.emulateMedia({ colorScheme: "dark" });
  await expect.poll(async () => (await stubColors())[0]).not.toBe(light[0]);
  for (const color of [...light, ...await stubColors()]) expect(color).not.toBe("rgba(0, 0, 0, 0)");
  expect(await styleOf(tickets(page).first(), "background-color")).not.toBe("rgba(0, 0, 0, 0)");
});

test("tickets next to each other differ in color, and logos depend on the name", async ({ page }) => {
  await page.goto("/favorites/");
  const colors = await page.locator(".favorites ul").evaluateAll((lists) => lists.map((list) => [...list.children].map(({ className }) => className)));
  for (const list of colors) expect(list.filter((color, index) => color === list[index - 1])).toEqual([]);
  const logos = await page.locator(".ticket path:first-child").evaluateAll((paths) => paths.map((path) => path.getAttribute("d")));
  expect(logos).toHaveLength(await tickets(page).count());
  expect(new Set(logos).size).toBeGreaterThan(logos.length / 2);
});

test("the name stays between the logo and the years on a small phone", async ({ page }) => {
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

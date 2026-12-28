// Stands in for a page that could not be loaded, at the address of that page.
import { find } from "./elements.mjs";

const section = find(HTMLElement, "#stored-pages");
const list = find(HTMLUListElement, "ul", section);

const linkTo = async (path: string): Promise<HTMLLIElement> => {
  const page = new DOMParser().parseFromString(await (await caches.match(path))?.text() ?? "", "text/html");
  const link = document.createElement("a");
  link.href = path;
  link.textContent = page.querySelector("h1")?.textContent ?? path;
  const item = document.createElement("li");
  item.append(link);
  return item;
};

const listPages = async (): Promise<void> => {
  const names = await caches.keys();
  const requests = await Promise.all(names.map(async (name) => (await caches.open(name)).keys()));
  const paths = new Set(requests.flat().map(({ url }) => new URL(url).pathname));
  const pages = [...paths].filter((path) => path.endsWith("/") && path !== "/offline/").toSorted();
  if (pages.length === 0) return;
  list.append(...await Promise.all(pages.map(linkTo)));
  section.hidden = false;
};

const tryAgain = (): void => { location.reload(); };

addEventListener("online", tryAgain);
find(HTMLButtonElement, "#try-again").addEventListener("click", tryAgain);
if ("caches" in window) void listPages();

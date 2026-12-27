// The menu of the installed site at the lower edge of a phone works like the one of other apps.
import { find, findAll } from "./elements.mjs";

const tabs = find(HTMLElement, ".tabs");
const home = find(HTMLAnchorElement, ".home-tab");

const hasModifier = (event: MouseEvent): boolean => event.metaKey || event.ctrlKey || event.shiftKey || event.altKey;

interface PreviousPage {
  path: string;
  distance: number;
}

const { hash: hashAtStart } = location;

// The page before this one, if it is known and part of this site. Jumps within a page do not count.
const previousPage = (): PreviousPage | undefined => {
  if ("navigation" in window) {
    const { currentEntry } = window.navigation;
    const index = currentEntry?.index ?? 0;
    const paths = window.navigation.entries().slice(0, index).map(({ url }) => (url === null ? "" : new URL(url).pathname));
    const isOther = paths.map((path) => path !== location.pathname);
    const position = isOther.lastIndexOf(true);
    return position === -1 ? undefined : { path: paths[position] ?? "", distance: position - index };
  }
  // Before Safari 26.2 and Firefox 147, a jump hides how far away it is, and after a change between tabs it is unknown.
  const isKnown = location.hash === hashAtStart && history.length > 1 && document.referrer.startsWith(`${location.origin}/`);
  return isKnown ? { path: new URL(document.referrer).pathname, distance: -1 } : undefined;
};

// As in other apps, "back" leads from every tab to the home page and from there out of the app.
const openTab = (tab: HTMLAnchorElement): void => {
  const previous = previousPage();
  if (tab.getAttribute("aria-current") === "page") scrollTo(0, 0);
  else if (tab === home && previous?.path === home.pathname) history.go(previous.distance);
  else location.replace(tab.href);
};

tabs.addEventListener("click", (event) => {
  const tab = event.target instanceof Element ? event.target.closest("a") : null;
  const isBar = getComputedStyle(tabs).position === "fixed";
  if (!tab || !isBar || hasModifier(event)) return;
  const [current] = findAll(HTMLAnchorElement, '[aria-current="page"]', tabs);
  // Below a tab and on the home page, the way back stays.
  if (!current || (current === home && tab !== home)) return;
  event.preventDefault();
  openTab(tab);
});

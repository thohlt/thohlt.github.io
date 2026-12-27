// What the installed site needs because it has no browser around it. Everything here is hidden in a browser.
import { find, findAll } from "./elements.mjs";

const RESET_AFTER_MS = 2000;

const root = document.documentElement;
const header = find(HTMLElement, ".site-header");
const heading = find(HTMLElement, "h1");
const tabs = find(HTMLElement, ".tabs");
const home = find(HTMLAnchorElement, ".home-tab");
const [back] = findAll(HTMLAnchorElement, ".back");
const shareButton = find(HTMLButtonElement, ".share-button");
const shareStatus = find(HTMLElement, ".share-status");

// A page can move from the browser into the app and back without loading again.
const followDisplayMode = (): void => {
  const appWindow = matchMedia(find(HTMLLinkElement, "#installed-styles").media);
  appWindow.addEventListener("change", () => { root.toggleAttribute("data-app", appWindow.matches); });
};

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

// Back to the same place on the page before. Without one, the link leads to the page above this one.
back?.addEventListener("click", (event) => {
  const previous = previousPage();
  if (hasModifier(event) || !previous) return;
  event.preventDefault();
  history.go(previous.distance);
});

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

const showHeadingInBar = (): void => {
  const observer = new IntersectionObserver(([entry]) => {
    if (entry) root.toggleAttribute("data-heading-passed", !entry.isIntersecting && entry.boundingClientRect.top < header.offsetHeight);
  }, { rootMargin: `-${header.offsetHeight}px 0px 0px` });
  observer.observe(heading);
};

const setLabel = (button: HTMLButtonElement, label: string): void => {
  if (button === shareButton) button.title = label;
  else button.textContent = label;
};

const resetTimers = new Map<HTMLButtonElement, number>();
const report = (button: HTMLButtonElement, message: string): void => {
  setLabel(button, message);
  shareStatus.textContent = message;
  clearTimeout(resetTimers.get(button));
  resetTimers.set(button, setTimeout(() => {
    setLabel(button, "Share");
    button.removeAttribute("data-copied");
    shareStatus.textContent = "";
  }, RESET_AFTER_MS));
};

const copyAddress = async (button: HTMLButtonElement): Promise<void> => {
  try {
    await navigator.clipboard.writeText(location.href);
    button.toggleAttribute("data-copied", true);
    report(button, "Link copied");
  } catch {
    report(button, "Copy failed");
  }
};

const share = async (button: HTMLButtonElement): Promise<void> => {
  // Not in Firefox and in Chrome on Linux.
  if (!("share" in navigator)) {
    await copyAddress(button);
    return;
  }
  // In the photo viewer, the address already names the photo. The error only says that the menu was closed.
  await navigator.share({ title: document.title, url: location.href }).catch(() => undefined);
};

for (const button of findAll(HTMLButtonElement, ".share-button, .lightbox-share button")) {
  button.addEventListener("click", () => { void share(button); });
}
followDisplayMode();
showHeadingInBar();

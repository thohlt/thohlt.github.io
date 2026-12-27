// What the installed site needs because it has no browser around it. All of it is hidden in a browser.
import { find, findAll } from "./elements.mjs";

const RESET_AFTER_MS = 2000;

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

const offerSharing = (button: HTMLButtonElement, status: HTMLElement): void => {
  let resetTimer: number | undefined;
  const report = (message: string): void => {
    button.title = message;
    status.textContent = message;
    clearTimeout(resetTimer);
    resetTimer = setTimeout(() => {
      button.title = "Share";
      button.removeAttribute("data-copied");
      status.textContent = "";
    }, RESET_AFTER_MS);
  };

  const copyAddress = async (): Promise<void> => {
    try {
      await navigator.clipboard.writeText(location.href);
      button.toggleAttribute("data-copied", true);
      report("Link copied");
    } catch {
      report("Copy failed");
    }
  };

  button.addEventListener("click", () => {
    // The error only says that the menu was closed.
    if ("share" in navigator) navigator.share({ title: document.title, url: location.href }).catch(() => undefined);
    // Firefox and Chrome on Linux have no such menu.
    else void copyAddress();
  });
};

// Right after a deploy, an old page without the button can get this script.
const [shareButton] = findAll(HTMLButtonElement, ".share-button");
const [shareStatus] = findAll(HTMLElement, ".share-status");
if (shareButton && shareStatus) offerSharing(shareButton, shareStatus);

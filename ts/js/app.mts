// What the installed site needs because it has no browser around it. All of it is hidden in a browser.
import { find, findAll } from "./elements.mjs";

const RESET_AFTER_MS = 2000;

const tabs = find(HTMLElement, ".tabs");
const home = find(HTMLAnchorElement, ".home-tab");

const hasModifier = (event: MouseEvent): boolean => event.metaKey || event.ctrlKey || event.shiftKey || event.altKey;

// How far back the page before this one is, if it was the home page. Jumps within a page do not count.
const wayHome = (): number | undefined => {
  if (!("navigation" in window)) return undefined;
  const { navigation } = window;
  const entries = navigation.entries().slice(0, navigation.currentEntry?.index);
  const position = entries.findLastIndex(({ url }) => url !== null && new URL(url).pathname !== location.pathname);
  const url = entries[position]?.url ?? location.href;
  return new URL(url).pathname === home.pathname ? position - entries.length : undefined;
};

// As in other apps, "back" leads from every tab to the home page and from there out of the app.
const openTab = (tab: HTMLAnchorElement): void => {
  const distance = tab === home ? wayHome() : undefined;
  if (tab.getAttribute("aria-current") === "page") scrollTo(0, 0);
  else if (distance === undefined) location.replace(tab.href);
  else history.go(distance);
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

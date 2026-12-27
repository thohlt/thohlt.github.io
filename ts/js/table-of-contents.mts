import { find, findAll, findAround } from "./elements.mjs";

const SIDEBAR_QUERY = "(min-width: 1124px)";
const READING_LINE = 0.25;

const toc = find(HTMLElement, ".toc");
const details = find(HTMLDetailsElement, "details", toc);
const summary = find(HTMLElement, "summary", toc);
const list = find(HTMLElement, "details > ul", toc);
const currentTitle = find(HTMLElement, ".toc-current", toc);
const links = findAll(HTMLAnchorElement, "a", toc);
const headings = links.map((link) => document.getElementById(decodeURIComponent(link.hash.slice(1))));

const sidebarMedia = matchMedia(SIDEBAR_QUERY);
let isSidebar = sidebarMedia.matches;
let currentLink: HTMLAnchorElement | undefined;
// A picked entry stays current until the page scrolls.
let picked: { index: number; scrollY: number } | undefined;

const isOpenBar = (): boolean => details.open && !isSidebar;

const pixels = (length: string): number => {
  const number = Number.parseFloat(length);
  return Number.isNaN(number) ? 0 : number;
};

const stickyTop = (): number => pixels(getComputedStyle(toc).top);

// The CSS ends the list above the bottom of the screen, wherever it starts.
const fitListToScreen = (): void => {
  const top = isSidebar ? Math.max(toc.getBoundingClientRect().top, stickyTop()) : summary.getBoundingClientRect().bottom;
  toc.style.setProperty("--toc-list-top", `${Math.max(top, 0)}px`);
};

const switchLayout = (): void => {
  isSidebar = sidebarMedia.matches;
  details.open = isSidebar;
  fitListToScreen();
};

// On short screens the title leaves little room, so the bar moves to the top.
const makeRoomForList = (): void => {
  const isCutOff = list.scrollHeight > list.clientHeight;
  if (!isCutOff || list.clientHeight >= innerHeight / 2) return;
  scrollBy(0, toc.getBoundingClientRect().top - stickyTop());
  fitListToScreen();
};

const showCurrentEntry = (): void => {
  if (!isOpenBar()) return;
  fitListToScreen();
  makeRoomForList();
  const link = currentLink ?? links[0];
  if (!link) return;
  link.focus({ preventScroll: true });
  keepInListView(link);
};

const rememberPick = (event: Event): void => {
  const link = findAround(HTMLAnchorElement, event, "a");
  if (!link) return;
  const index = links.indexOf(link);
  requestAnimationFrame(() => {
    picked = { index, scrollY };
    markSectionBeingRead();
  });
};

const closeOnOutsideClick = ({ target }: Event): void => {
  const isOnSummary = target instanceof Node && summary.contains(target);
  if (isOpenBar() && !isOnSummary) details.open = false;
};

const handleKeys = (event: KeyboardEvent): void => {
  if (event.key === "Escape" && isOpenBar()) {
    details.open = false;
    summary.focus();
  }

  const index = links.findIndex((link) => link === document.activeElement);
  const step = { ArrowDown: 1, ArrowUp: -1 }[event.key];
  if (index === -1 || step === undefined) return;
  event.preventDefault();
  links[(index + step + links.length) % links.length]?.focus();
};

const keepInListView = (link: HTMLElement): void => {
  const scroller = isSidebar ? toc : list;
  if (!details.open || scroller.scrollHeight <= scroller.clientHeight) return;
  const offset = link.getBoundingClientRect().top - scroller.getBoundingClientRect().top;
  if (offset < 0 || offset > scroller.clientHeight - link.offsetHeight) scroller.scrollTop += offset - scroller.clientHeight / 3;
};

const readingLine = (): number => {
  // On short screens a linked heading stops below the reading line.
  const [heading] = headings;
  const scrollMargin = heading ? pixels(getComputedStyle(heading).scrollMarginTop) : 0;
  // Near the end the last headings can't reach the line, so it moves down.
  const scrollLeft = document.documentElement.scrollHeight - innerHeight - scrollY;
  return Math.max(innerHeight * READING_LINE, scrollMargin + 1, innerHeight - scrollLeft);
};

const lastLinkAbove = (line: number): HTMLAnchorElement | undefined => links.filter((_, index) => (headings[index]?.getBoundingClientRect().top ?? Infinity) <= line).pop();

const markSectionBeingRead = (): void => {
  if (picked && scrollY !== picked.scrollY) picked = undefined;
  const link = picked ? links[picked.index] : lastLinkAbove(readingLine());
  if (link === currentLink) return;

  currentLink?.removeAttribute("aria-current");
  link?.setAttribute("aria-current", "location");
  currentTitle.textContent = link?.textContent ?? "";
  currentLink = link;
  if (link) keepInListView(link);
};

let scheduledFrame = 0;
const onScroll = (): void => {
  scheduledFrame ||= requestAnimationFrame(() => {
    scheduledFrame = 0;
    fitListToScreen();
    markSectionBeingRead();
  });
};

sidebarMedia.addEventListener("change", switchLayout);
details.addEventListener("toggle", showCurrentEntry);
document.addEventListener("click", closeOnOutsideClick);
toc.addEventListener("keydown", handleKeys);
toc.addEventListener("click", rememberPick);
addEventListener("scroll", onScroll, { passive: true });
addEventListener("resize", onScroll);
fitListToScreen();
markSectionBeingRead();

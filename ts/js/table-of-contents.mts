const SIDEBAR_QUERY = "(min-width: 1124px)";
const READING_LINE = 0.25;

const toc = document.querySelector<HTMLElement>(".toc")!;
const details = toc.querySelector("details")!;
const summary = toc.querySelector("summary")!;
const list = toc.querySelector("details > ul")!;
const currentTitle = toc.querySelector(".toc-current")!;
const links = [...toc.querySelectorAll("a")];
const headings = links.map((link) => document.getElementById(decodeURIComponent(link.hash.slice(1))));

const sidebarMedia = matchMedia(SIDEBAR_QUERY);
let isSidebar = sidebarMedia.matches;
let currentLink: HTMLAnchorElement | undefined;
// A picked entry stays current until the page scrolls.
let picked: { index: number; scrollY: number } | undefined;

const isOpenBar = () => details.open && !isSidebar;

const stickyTop = () => parseFloat(getComputedStyle(toc).top) || 0;

// The CSS ends the list above the bottom of the screen, wherever it starts.
const fitListToScreen = () => {
  const top = isSidebar ? Math.max(toc.getBoundingClientRect().top, stickyTop()) : summary.getBoundingClientRect().bottom;
  toc.style.setProperty("--toc-list-top", `${Math.max(top, 0)}px`);
};

const switchLayout = () => {
  isSidebar = sidebarMedia.matches;
  details.open = isSidebar;
  fitListToScreen();
};

// On short screens the title leaves little room, so the bar moves to the top.
const makeRoomForList = () => {
  const isCutOff = list.scrollHeight > list.clientHeight;
  if (!isCutOff || list.clientHeight >= innerHeight / 2) return;
  scrollBy(0, toc.getBoundingClientRect().top - stickyTop());
  fitListToScreen();
};

const showCurrentEntry = () => {
  if (!isOpenBar()) return;
  fitListToScreen();
  makeRoomForList();
  const link = currentLink ?? links[0]!;
  link.focus({ preventScroll: true });
  keepInListView(link);
};

const rememberPick = ({ target }: Event) => {
  const index = links.indexOf((target as Element).closest("a")!);
  if (index === -1) return;
  requestAnimationFrame(() => {
    picked = { index, scrollY };
    markSectionBeingRead();
  });
};

const closeOnOutsideClick = ({ target }: Event) => {
  if (isOpenBar() && !summary.contains(target as Node)) details.open = false;
};

const handleKeys = (event: KeyboardEvent) => {
  if (event.key === "Escape" && isOpenBar()) {
    details.open = false;
    summary.focus();
  }

  const index = links.indexOf(document.activeElement as HTMLAnchorElement);
  const step = { ArrowDown: 1, ArrowUp: -1 }[event.key];
  if (index === -1 || !step) return;
  event.preventDefault();
  links[(index + step + links.length) % links.length]!.focus();
};

const keepInListView = (link: HTMLElement) => {
  const scroller = isSidebar ? toc : list;
  if (!details.open || scroller.scrollHeight <= scroller.clientHeight) return;
  const offset = link.getBoundingClientRect().top - scroller.getBoundingClientRect().top;
  if (offset < 0 || offset > scroller.clientHeight - link.offsetHeight) scroller.scrollTop += offset - scroller.clientHeight / 3;
};

const readingLine = () => {
  // On short screens a linked heading stops below the reading line.
  const scrollMargin = parseFloat(getComputedStyle(headings[0]!).scrollMarginTop) || 0;
  // Near the end the last headings can't reach the line, so it moves down.
  const scrollLeft = document.documentElement.scrollHeight - innerHeight - scrollY;
  return Math.max(innerHeight * READING_LINE, scrollMargin + 1, innerHeight - scrollLeft);
};

const lastLinkAbove = (line: number) => links.filter((_, index) => (headings[index]?.getBoundingClientRect().top ?? Infinity) <= line).pop();

const markSectionBeingRead = () => {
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
const onScroll = () => {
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

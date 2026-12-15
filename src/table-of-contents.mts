import { eventElement, required, requiredAll } from "./dom.mts";

const SIDEBAR_QUERY = "(width >= 1124px)";
const READING_LINE = 0.25;
const ARROW_STEPS: Partial<Record<string, number>> = { ArrowDown: 1, ArrowUp: -1 };

const toc = required(".toc", HTMLElement);
const details = required("details", HTMLDetailsElement, toc);
const summary = required("summary", HTMLElement, details);
const currentTitle = required(".toc-current", HTMLElement, toc);
const links = requiredAll("a", HTMLAnchorElement, toc);
const headings = links.map((link) => document.getElementById(decodeURIComponent(link.hash.slice(1))));

const sidebarMedia = matchMedia(SIDEBAR_QUERY);
let isSidebar = sidebarMedia.matches;
let currentLink: HTMLAnchorElement | undefined;

const isOpenBar = () => details.open && !isSidebar;

const switchLayout = () => {
  isSidebar = sidebarMedia.matches;
  details.open = isSidebar;
};

const focusCurrentEntry = () => {
  if (isOpenBar()) (currentLink ?? links[0])?.focus({ preventScroll: true });
};

const closeOnOutsideClick = (event: MouseEvent) => {
  const target = eventElement(event);
  if (isOpenBar() && !(target && summary.contains(target))) details.open = false;
};

const handleKeys = (event: KeyboardEvent) => {
  if (event.key === "Escape" && isOpenBar()) {
    details.open = false;
    summary.focus();
  }

  const index = links.findIndex((link) => link === document.activeElement);
  const step = ARROW_STEPS[event.key];
  if (index === -1 || !step) return;
  event.preventDefault();
  links.at((index + step) % links.length)?.focus();
};

const keepInSidebarView = (link: HTMLAnchorElement) => {
  if (!isSidebar || toc.scrollHeight <= toc.clientHeight) return;
  const offset = link.getBoundingClientRect().top - toc.getBoundingClientRect().top;
  if (offset < 0 || offset > toc.clientHeight - link.offsetHeight) toc.scrollTop += offset - toc.clientHeight / 3;
};

const markSectionBeingRead = () => {
  const readingLine = innerHeight * READING_LINE;
  const index = headings.findLastIndex((heading) => heading !== null && heading.getBoundingClientRect().top <= readingLine);
  const link = links[index];
  if (link === currentLink) return;

  currentLink?.removeAttribute("aria-current");
  link?.setAttribute("aria-current", "location");
  currentTitle.textContent = link?.textContent ?? "";
  currentLink = link;
  if (link) keepInSidebarView(link);
};

let scheduledFrame = 0;
const onScroll = () => {
  scheduledFrame ||= requestAnimationFrame(() => {
    scheduledFrame = 0;
    markSectionBeingRead();
  });
};

sidebarMedia.addEventListener("change", switchLayout);
details.addEventListener("toggle", focusCurrentEntry);
document.addEventListener("click", closeOnOutsideClick);
toc.addEventListener("keydown", handleKeys);
addEventListener("scroll", onScroll, { passive: true });
markSectionBeingRead();

const SIDEBAR_QUERY = "(width >= 1124px)";
const READING_LINE = 0.25;

const toc = document.querySelector(".toc");
const details = toc.querySelector("details");
const summary = toc.querySelector("summary");
const currentTitle = toc.querySelector(".toc-current");
const links = [...toc.querySelectorAll("a")];
const headings = links.map((link) => document.getElementById(decodeURIComponent(link.hash.slice(1))));

const sidebarMedia = matchMedia(SIDEBAR_QUERY);
let isSidebar = sidebarMedia.matches;
let currentLink;

const isOpenBar = () => details.open && !isSidebar;

const switchLayout = () => {
  isSidebar = sidebarMedia.matches;
  details.open = isSidebar;
};

const focusCurrentEntry = () => {
  if (isOpenBar()) (toc.querySelector("[aria-current]") ?? links[0]).focus({ preventScroll: true });
};

const closeOnOutsideClick = ({ target }) => {
  if (isOpenBar() && !summary.contains(target)) details.open = false;
};

const handleKeys = (event) => {
  if (event.key === "Escape" && isOpenBar()) {
    details.open = false;
    summary.focus();
  }

  const index = links.indexOf(document.activeElement);
  const step = { ArrowDown: 1, ArrowUp: -1 }[event.key];
  if (index === -1 || !step) return;
  event.preventDefault();
  links.at((index + step) % links.length).focus();
};

const keepInSidebarView = (link) => {
  if (!isSidebar || toc.scrollHeight <= toc.clientHeight) return;
  const offset = link.getBoundingClientRect().top - toc.getBoundingClientRect().top;
  if (offset < 0 || offset > toc.clientHeight - link.offsetHeight) toc.scrollTop += offset - toc.clientHeight / 3;
};

const markSectionBeingRead = () => {
  const readingLine = innerHeight * READING_LINE;
  const index = headings.findLastIndex((heading) => heading?.getBoundingClientRect().top <= readingLine);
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

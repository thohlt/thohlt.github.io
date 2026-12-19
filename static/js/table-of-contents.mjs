const SIDEBAR_QUERY = "(min-width: 1124px)";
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
// A picked entry stays current until the page scrolls, even if another heading crosses the line at the end.
let picked;

const isOpenBar = () => details.open && !isSidebar;

const switchLayout = () => {
  isSidebar = sidebarMedia.matches;
  details.open = isSidebar;
};

const focusCurrentEntry = () => {
  if (isOpenBar()) (toc.querySelector("[aria-current]") ?? links[0]).focus({ preventScroll: true });
};

const rememberPick = ({ target }) => {
  const index = links.indexOf(target.closest("a"));
  if (index === -1) return;
  requestAnimationFrame(() => {
    picked = { index, scrollY };
    markSectionBeingRead();
  });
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
  links[(index + step + links.length) % links.length].focus();
};

const keepInSidebarView = (link) => {
  if (!isSidebar || toc.scrollHeight <= toc.clientHeight) return;
  const offset = link.getBoundingClientRect().top - toc.getBoundingClientRect().top;
  if (offset < 0 || offset > toc.clientHeight - link.offsetHeight) toc.scrollTop += offset - toc.clientHeight / 3;
};

const markSectionBeingRead = () => {
  // A heading scrolled to by a link stops at its scroll margin, which on short screens is below the reading line.
  const scrollMargin = parseFloat(getComputedStyle(headings[0]).scrollMarginTop) || 0;
  // Near the end the last headings can't reach the line, so it moves down to the bottom of the viewport.
  const scrollLeft = document.documentElement.scrollHeight - innerHeight - scrollY;
  const readingLine = Math.max(innerHeight * READING_LINE, scrollMargin + 1, innerHeight - scrollLeft);
  if (picked && scrollY !== picked.scrollY) picked = undefined;
  const link = picked
    ? links[picked.index]
    : links.filter((_, index) => headings[index]?.getBoundingClientRect().top <= readingLine).pop();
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
toc.addEventListener("click", rememberPick);
addEventListener("scroll", onScroll, { passive: true });
addEventListener("resize", onScroll);
markSectionBeingRead();

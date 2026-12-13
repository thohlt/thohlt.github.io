const SWIPE_DISTANCE = 50;

const root = document.documentElement;
const gallery = document.querySelector(".gallery");
const dialog = document.querySelector(".lightbox");
const figure = dialog.querySelector("figure");
const caption = dialog.querySelector(".lightbox-caption");
const position = dialog.querySelector(".lightbox-position");
const originalLink = dialog.querySelector("figcaption a");
const [closeButton, previousButton, nextButton] = dialog.querySelectorAll("button");

let links = [];
let currentIndex = -1;
let latestRequest = 0;

const visibleLinks = () => [...gallery.children].filter((item) => !item.hidden).map((item) => item.firstElementChild);

const decodedImages = new Map();

const loadImage = (url) => {
  if (!decodedImages.has(url)) {
    const image = new Image();
    image.src = url;
    image.ready = image.decode().then(() => image, () => image);
    decodedImages.set(url, image);
  }
  return decodedImages.get(url);
};

const keepOnlyImages = (urls) => {
  for (const url of decodedImages.keys()) if (!urls.has(url)) decodedImages.delete(url);
};

const placeImage = (image, link) => {
  const { width, height, caption: text } = link.dataset;
  image.alt = text;
  image.style.setProperty("--ratio", width / height);
  if (!figure.querySelector("img")) figure.prepend(document.createElement("img"));
  if (figure.firstElementChild !== image) figure.querySelector("img").replaceWith(image);
};

const updateDetails = (index, link) => {
  caption.textContent = link.dataset.caption;
  position.textContent = `(${index + 1} of ${links.length})`;
  originalLink.href = link.dataset.original;
  previousButton.disabled = index === 0;
  nextButton.disabled = index === links.length - 1;
  if (document.activeElement?.disabled) closeButton.focus();
};

const preloadNeighbours = (index, link, thumbnail) => {
  const neighbours = [links[index - 1], links[index + 1]].filter(Boolean);
  keepOnlyImages(new Set([link.href, thumbnail.src, ...neighbours.map((neighbour) => neighbour.href)]));
  for (const neighbour of neighbours) loadImage(neighbour.href);
};

const show = async (index) => {
  const link = links[index];
  if (!link) return;

  const request = ++latestRequest;
  const thumbnailElement = link.querySelector("img");
  const large = loadImage(link.href);
  const thumbnail = loadImage(thumbnailElement.currentSrc || thumbnailElement.src);
  const firstReady = await Promise.race([large.ready, thumbnail.ready]);
  if (request !== latestRequest) return;

  currentIndex = index;
  placeImage(firstReady, link);
  updateDetails(index, link);
  history.replaceState(null, "", `${location.pathname}${location.search}#${link.id}`);
  if (!dialog.open) dialog.showModal();
  root.removeAttribute("data-opening-photo");
  preloadNeighbours(index, link, thumbnail);

  if (firstReady !== large) {
    await large.ready;
    if (request === latestRequest) placeImage(large, link);
  }
};

const open = (link) => {
  links = visibleLinks();
  show(links.indexOf(link));
};

const openFromHash = () => {
  const link = visibleLinks().find((candidate) => `#${candidate.id}` === location.hash);
  if (link) open(link);
  else root.removeAttribute("data-opening-photo");
};

const hasModifier = (event) => event.metaKey || event.ctrlKey || event.shiftKey || event.altKey;

gallery.addEventListener("click", (event) => {
  const link = event.target.closest("a");
  if (!link || hasModifier(event)) return;
  event.preventDefault();
  open(link);
});

previousButton.addEventListener("click", () => show(currentIndex - 1));
nextButton.addEventListener("click", () => show(currentIndex + 1));
if (!("command" in HTMLButtonElement.prototype)) closeButton.addEventListener("click", () => dialog.close());

dialog.addEventListener("keydown", (event) => {
  const target = { ArrowLeft: currentIndex - 1, ArrowRight: currentIndex + 1, Home: 0, End: links.length - 1 }[event.key];
  if (target === undefined) return;
  event.preventDefault();
  show(target);
});

let swipeStart = null;
dialog.addEventListener("pointerdown", (event) => {
  if (event.pointerType !== "mouse") swipeStart = { x: event.clientX, y: event.clientY };
});
dialog.addEventListener("pointerup", (event) => {
  if (!swipeStart) return;
  const dx = event.clientX - swipeStart.x;
  const dy = event.clientY - swipeStart.y;
  swipeStart = null;
  if (Math.abs(dx) > SWIPE_DISTANCE && Math.abs(dx) > Math.abs(dy)) show(currentIndex + (dx < 0 ? 1 : -1));
});

dialog.addEventListener("click", (event) => {
  if (event.target === dialog) dialog.close();
});

dialog.addEventListener("close", () => {
  history.replaceState(null, "", location.pathname + location.search);
  links[currentIndex]?.focus();
});

addEventListener("hashchange", openFromHash);
dialog.dataset.ready = "";
openFromHash();

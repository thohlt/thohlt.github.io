import { childrenOf, eventElement, required } from "./dom.mts";

const SWIPE_DISTANCE = 50;

interface LoadingImage {
  image: HTMLImageElement;
  /** Resolves with the image once it is decoded, or once decoding failed. */
  ready: Promise<HTMLImageElement>;
}

interface PhotoDetails {
  width: number;
  height: number;
  caption: string;
  original: string;
}

interface Point {
  x: number;
  y: number;
}

const root = document.documentElement;
const gallery = required(".gallery", HTMLElement);
const dialog = required(".lightbox", HTMLDialogElement);
const figure = required("figure", HTMLElement, dialog);
const caption = required(".lightbox-caption", HTMLElement, dialog);
const position = required(".lightbox-position", HTMLElement, dialog);
const originalLink = required("figcaption a", HTMLAnchorElement, dialog);
const closeButton = required(".lightbox-close", HTMLButtonElement, dialog);
const previousButton = required(".lightbox-prev", HTMLButtonElement, dialog);
const nextButton = required(".lightbox-next", HTMLButtonElement, dialog);

let links: HTMLAnchorElement[] = [];
let currentIndex = -1;
let latestRequest = 0;

const visibleLinks = () =>
  childrenOf(gallery, HTMLLIElement)
    .filter((item) => !item.hidden)
    .map((item) => required("a", HTMLAnchorElement, item));

const detailsOf = (link: HTMLAnchorElement): PhotoDetails => {
  const { width, height, caption = "", original = link.href } = link.dataset;
  return { width: Number(width), height: Number(height), caption, original };
};

const decodedImages = new Map<string, LoadingImage>();

const loadImage = (url: string): LoadingImage => {
  let loading = decodedImages.get(url);
  if (!loading) {
    const image = new Image();
    image.src = url;
    loading = { image, ready: image.decode().then(() => image, () => image) };
    decodedImages.set(url, loading);
  }
  return loading;
};

const keepOnlyImages = (urls: Set<string>) => {
  for (const url of decodedImages.keys()) if (!urls.has(url)) decodedImages.delete(url);
};

const placeImage = (image: HTMLImageElement, link: HTMLAnchorElement) => {
  const { width, height, caption: text } = detailsOf(link);
  image.alt = text;
  image.style.setProperty("--ratio", String(width / height));
  const current = figure.querySelector("img");
  if (!current) figure.prepend(image);
  else if (current !== image) current.replaceWith(image);
};

const updateDetails = (index: number, link: HTMLAnchorElement) => {
  const details = detailsOf(link);
  caption.textContent = details.caption;
  position.textContent = `(${index + 1} of ${links.length})`;
  originalLink.href = details.original;
  previousButton.disabled = index === 0;
  nextButton.disabled = index === links.length - 1;
  if (document.activeElement instanceof HTMLButtonElement && document.activeElement.disabled) closeButton.focus();
};

const preloadNeighbours = (index: number, link: HTMLAnchorElement, thumbnail: LoadingImage) => {
  const neighbours = [links[index - 1], links[index + 1]].filter((neighbour) => neighbour !== undefined);
  keepOnlyImages(new Set([link.href, thumbnail.image.src, ...neighbours.map((neighbour) => neighbour.href)]));
  for (const neighbour of neighbours) loadImage(neighbour.href);
};

const show = async (index: number) => {
  const link = links[index];
  if (!link) return;

  const request = ++latestRequest;
  const thumbnailElement = required("img", HTMLImageElement, link);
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

  if (firstReady !== large.image) {
    await large.ready;
    if (request === latestRequest) placeImage(large.image, link);
  }
};

const open = (link: HTMLAnchorElement) => {
  links = visibleLinks();
  show(links.indexOf(link));
};

const openFromHash = () => {
  const link = visibleLinks().find((candidate) => `#${candidate.id}` === location.hash);
  if (link) open(link);
  else root.removeAttribute("data-opening-photo");
};

const hasModifier = (event: MouseEvent) => event.metaKey || event.ctrlKey || event.shiftKey || event.altKey;

gallery.addEventListener("click", (event) => {
  const link = eventElement(event)?.closest("a");
  if (!link || hasModifier(event)) return;
  event.preventDefault();
  open(link);
});

previousButton.addEventListener("click", () => show(currentIndex - 1));
nextButton.addEventListener("click", () => show(currentIndex + 1));
if (!("command" in HTMLButtonElement.prototype)) closeButton.addEventListener("click", () => dialog.close());

dialog.addEventListener("keydown", (event) => {
  const targets: Partial<Record<string, number>> = {
    ArrowLeft: currentIndex - 1,
    ArrowRight: currentIndex + 1,
    Home: 0,
    End: links.length - 1,
  };
  const target = targets[event.key];
  if (target === undefined) return;
  event.preventDefault();
  show(target);
});

let swipeStart: Point | null = null;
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
dialog.dataset["ready"] = "";
openFromHash();

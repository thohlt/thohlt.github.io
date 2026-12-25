const SWIPE_DISTANCE = 50;
const MAX_MAGNIFICATION = 2.5;
const MIN_MAGNIFICATION = 1.15;

const root = document.documentElement;
const dialog = document.querySelector(".lightbox");
const figure = dialog.querySelector("figure");
const caption = dialog.querySelector(".lightbox-caption");
const position = dialog.querySelector(".lightbox-position");
const originalLink = dialog.querySelector("figcaption a");
const closeButton = dialog.querySelector(".lightbox-close");
const zoomButton = dialog.querySelector(".lightbox-zoom");
const nav = dialog.querySelector(".lightbox-nav");
const previousButton = dialog.querySelector(".lightbox-prev");
const nextButton = dialog.querySelector(".lightbox-next");

let links = [];
let currentIndex = -1;
let latestRequest = 0;

const visibleLinks = () => [...document.querySelectorAll(".gallery > :not([hidden]) > a, .post-image")];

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
  const { width, height } = link.dataset;
  image.alt = link.querySelector("img").alt;
  image.style.setProperty("--ratio", width / height);
  // Screenshots would look soft above their own size.
  if (zoomButton) image.style.setProperty("--max-width", `${width}px`);
  if (!figure.querySelector("img")) figure.prepend(document.createElement("img"));
  if (figure.firstElementChild !== image) figure.querySelector("img").replaceWith(image);
};

const updateDetails = (index, link) => {
  position.textContent = `${index + 1} of ${links.length}`;
  if (caption) {
    caption.textContent = link.dataset.caption;
    originalLink.href = link.dataset.original;
    // Set with the href: html-validate rejects rel on a link without one.
    originalLink.rel = "external";
  }
  // Read first: older browsers drop the focus as soon as the button is disabled.
  const focused = document.activeElement;
  previousButton.disabled = index === 0;
  nextButton.disabled = index === links.length - 1;
  if (focused?.disabled) closeButton.focus();
};

const preloadNeighbours = (index, link, thumbnail) => {
  const neighbours = [links[index - 1], links[index + 1]].filter(Boolean);
  keepOnlyImages(new Set([link.href, thumbnail.src, ...neighbours.map((neighbour) => neighbour.href)]));
  for (const neighbour of neighbours) loadImage(neighbour.href);
};

const isMagnified = () => dialog.hasAttribute("data-magnified");

const setMagnified = (magnified) => {
  dialog.toggleAttribute("data-magnified", magnified);
  const label = magnified ? "Zoom out" : "Zoom in";
  zoomButton.setAttribute("aria-label", label);
  zoomButton.title = label;
};

// Back to the fitted size, and offer zooming only if it makes a difference.
const resetZoom = () => {
  if (!zoomButton || !dialog.open) return;
  setMagnified(false);
  const fitted = figure.querySelector("img").clientWidth;
  const magnified = Math.min(links[currentIndex].dataset.width, fitted * MAX_MAGNIFICATION);
  dialog.style.setProperty("--magnified-width", `${magnified}px`);
  const canMagnify = magnified >= fitted * MIN_MAGNIFICATION;
  dialog.toggleAttribute("data-can-magnify", canMagnify);
  if (!canMagnify && document.activeElement === zoomButton) closeButton.focus();
  zoomButton.hidden = !canMagnify;
};

const stopAnimations = (image) => image.getAnimations().forEach((animation) => animation.cancel());

// Also waits for an animation that replaced the first one.
const animationsEnd = async (image) => {
  const animations = image.getAnimations();
  if (!animations.length) return;
  await Promise.allSettled(animations.map(({ finished }) => finished));
  await animationsEnd(image);
};

const fittedTransform = (image) => getComputedStyle(image).transform;

const transformOnto = (image, target) => {
  const from = image.getBoundingClientRect();
  const x = target.left + target.width / 2 - from.left - from.width / 2;
  const y = target.top + target.height / 2 - from.top - from.height / 2;
  const scale = Math.max(target.width / from.width, target.height / from.height);
  return String(new DOMMatrix(fittedTransform(image)).translate(x, y).scale(scale));
};

// The time comes from the CSS: 0 with reduced motion and in browsers that cannot fade the dialog.
const animatePhoto = (keyframesFrom) => {
  const image = figure.querySelector("img");
  const duration = parseFloat(getComputedStyle(dialog).transitionDuration) * 1000;
  if (!duration || !image.clientWidth) return undefined;
  stopAnimations(image);
  return image.animate(keyframesFrom(image), { duration, easing: "ease-out" });
};

const growFrom = (box) => animatePhoto((image) => ({ transform: [transformOnto(image, box), fittedTransform(image)] }));
const shrinkTo = (box) => animatePhoto((image) => ({ transform: [fittedTransform(image), transformOnto(image, box)] }));

const thumbnailBox = () => links[currentIndex].querySelector("img").getBoundingClientRect();

// Keeps the given point of the image where it is; without one, the center.
const toggleZoom = ({ x, y } = { x: dialog.clientWidth / 2, y: dialog.clientHeight / 2 }) => {
  const image = figure.querySelector("img");
  stopAnimations(image);
  const before = image.getBoundingClientRect();
  setMagnified(!isMagnified());
  if (isMagnified()) {
    const after = image.getBoundingClientRect();
    figure.scrollBy(
      after.left + ((x - before.left) / before.width) * after.width - x,
      after.top + ((y - before.top) / before.height) * after.height - y,
    );
  }
  growFrom(before);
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
  if (link.id) history.replaceState(null, "", `${location.pathname}${location.search}#${link.id}`);
  if (!dialog.open) {
    // The page is still covered then, and a fade would uncover it.
    dialog.toggleAttribute("data-opened-by-link", root.hasAttribute("data-opening-photo"));
    dialog.showModal();
    root.dataset.lightboxOpen = "";
    placeControls();
    growFrom(thumbnailBox());
  }
  resetZoom();
  root.removeAttribute("data-opening-photo");
  preloadNeighbours(index, link, thumbnail);

  if (firstReady !== large) {
    await large.ready;
    // Replacing the photo while it moves would make it jump.
    await animationsEnd(figure.querySelector("img"));
    if (request === latestRequest) placeImage(large, link);
  }
};

// Without @property (before Firefox 128) lengths come back as written, not in px.
const lengthOf = (style, name) => {
  const value = style.getPropertyValue(name).trim();
  const rem = value.endsWith("rem") ? parseFloat(getComputedStyle(root).fontSize) : 1;
  return parseFloat(value) * rem || 0;
};

// Decided for the widest photo, so the buttons stay put while paging.
const placeControls = () => {
  if (!dialog.open) return;
  const widest = Math.max(...links.map((link) => link.dataset.width / link.dataset.height));
  const maxWidth = zoomButton ? Math.max(...links.map((link) => link.dataset.width)) : Infinity;
  const style = getComputedStyle(dialog);
  const inset = Math.max(lengthOf(style, "--safe-left"), lengthOf(style, "--safe-right"));
  const { clientWidth: width, clientHeight: height } = dialog;
  const room = (width - Math.min(width, height * widest, maxWidth)) / 2 - inset;
  dialog.style.setProperty("--widest", widest);
  dialog.dataset.controls = links.length === 1 || room >= lengthOf(style, "--control") ? "side" : "below";
};

const open = (link) => {
  links = visibleLinks();
  // Room for the longest count, so the arrows next to it stay put.
  position.style.minInlineSize = `${`${links.length} of ${links.length}`.length}ch`;
  nav.hidden = links.length === 1;
  show(links.indexOf(link));
};

const openFromHash = () => {
  const link = visibleLinks().find((candidate) => `#${candidate.id}` === location.hash);
  if (link) open(link);
  else root.removeAttribute("data-opening-photo");
};

const hasModifier = (event) => event.metaKey || event.ctrlKey || event.shiftKey || event.altKey;

document.addEventListener("click", (event) => {
  const link = event.target.closest(".gallery a, .post-image");
  if (!link || hasModifier(event)) return;
  event.preventDefault();
  open(link);
});

previousButton.addEventListener("click", () => show(currentIndex - 1));
nextButton.addEventListener("click", () => show(currentIndex + 1));
if (!("command" in HTMLButtonElement.prototype)) closeButton.addEventListener("click", () => dialog.close());

zoomButton?.addEventListener("click", () => toggleZoom());

const SCROLL_STEPS = { ArrowLeft: [-80, 0], ArrowRight: [80, 0], ArrowUp: [0, -80], ArrowDown: [0, 80] };

dialog.addEventListener("keydown", (event) => {
  if (isMagnified() && event.key in SCROLL_STEPS) {
    event.preventDefault();
    figure.scrollBy(...SCROLL_STEPS[event.key]);
    return;
  }
  const target = { ArrowLeft: currentIndex - 1, ArrowRight: currentIndex + 1, Home: 0, End: links.length - 1 }[event.key];
  if (target === undefined) return;
  event.preventDefault();
  show(target);
});

const isPinchZoomed = () => (window.visualViewport?.scale ?? 1) > 1.01;
const isPannable = () => isPinchZoomed() || isMagnified();
window.visualViewport?.addEventListener("resize", () => dialog.toggleAttribute("data-zoomed", isPinchZoomed()));

// After a drag it did not scroll, Chrome on Android drops the next tap's click.
dialog.addEventListener(
  "touchmove",
  (event) => {
    if (event.touches.length === 1 && !isPannable()) event.preventDefault();
  },
  { passive: false },
);

let swipeStart = null;
dialog.addEventListener("pointerdown", (event) => {
  swipeStart = event.pointerType !== "mouse" && event.isPrimary && !isPannable() ? { x: event.clientX, y: event.clientY } : null;
});
dialog.addEventListener("pointercancel", () => {
  swipeStart = null;
});
dialog.addEventListener("pointerup", (event) => {
  if (!swipeStart) return;
  const dx = event.clientX - swipeStart.x;
  const dy = event.clientY - swipeStart.y;
  swipeStart = null;
  if (Math.abs(dx) > SWIPE_DISTANCE && Math.abs(dx) > Math.abs(dy)) show(currentIndex + (dx < 0 ? 1 : -1));
});

dialog.addEventListener("click", (event) => {
  if (event.target === dialog || event.target === figure) dialog.close();
  else if (event.target.matches("img") && dialog.hasAttribute("data-can-magnify")) toggleZoom({ x: event.clientX, y: event.clientY });
});

// Not in the close event, which comes after the fade out would have started.
dialog.addEventListener("beforetoggle", ({ newState }) => {
  if (newState === "closed") dialog.removeAttribute("data-opened-by-link");
});

dialog.addEventListener("close", () => {
  latestRequest += 1; // A photo that is still loading comes too late.
  delete root.dataset.lightboxOpen;
  const link = links[currentIndex];
  if (link?.id && location.hash === `#${link.id}`) history.replaceState(null, "", location.pathname + location.search);
  if (zoomButton) setMagnified(false);
  link?.focus();
  shrinkTo(thumbnailBox());
});

addEventListener("resize", () => {
  placeControls();
  resetZoom();
});
addEventListener("hashchange", openFromHash);
dialog.dataset.ready = "";
openFromHash();

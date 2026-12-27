type LoadedImage = HTMLImageElement & { ready: Promise<LoadedImage> };

interface ImageSource {
  srcset?: string | undefined;
  sizes?: string | undefined;
  address?: string | Promise<string> | undefined;
}

interface Point {
  x: number;
  y: number;
}

type Box = Pick<DOMRect, "left" | "top" | "width" | "height"> & { tilt?: number };
type Look = Pick<CSSStyleDeclaration, "transform"> & { opacity: string | number };

const SWIPE_DISTANCE = 50;
const PAGING_SHIFT = 64;
const MAX_MAGNIFICATION = 2.5;
const MIN_MAGNIFICATION = 1.15;
const FADE = "fade";

const root = document.documentElement;
const dialog = document.querySelector<HTMLDialogElement>(".lightbox")!;
const figure = dialog.querySelector("figure")!;
const caption = dialog.querySelector(".lightbox-caption");
const position = dialog.querySelector<HTMLElement>(".lightbox-position")!;
const originalLink = dialog.querySelector<HTMLAnchorElement>("figcaption a");
const original = dialog.querySelector<HTMLElement>(".lightbox-original");
const closeButton = dialog.querySelector<HTMLButtonElement>(".lightbox-close")!;
const zoomButton = dialog.querySelector<HTMLButtonElement>(".lightbox-zoom");
const nav = dialog.querySelector<HTMLElement>(".lightbox-nav")!;
const previousButton = dialog.querySelector<HTMLButtonElement>(".lightbox-prev")!;
const nextButton = dialog.querySelector<HTMLButtonElement>(".lightbox-next")!;

let links: HTMLAnchorElement[] = [];
let currentIndex = -1;
let openedLink: HTMLAnchorElement | null = null;
let latestRequest = 0;
let swipeStart: (Point & { shift?: number | undefined }) | null = null;
let originalDownload = new AbortController();

const visibleLinks = () => [...document.querySelectorAll<HTMLAnchorElement>(".gallery > :not([hidden]) > a, .post-image")];

const decodedImages = new Map<string, LoadedImage>();

const load = async (image: HTMLImageElement, { srcset, sizes, address }: ImageSource) => {
  if (srcset) Object.assign(image, { sizes, srcset });
  image.src = (await address)!;
  await image.decode();
};

const loadImage = (url: string, { srcset, sizes, address = url }: ImageSource = {}) => {
  if (!decodedImages.has(url)) {
    const image = new Image() as LoadedImage;
    image.ready = load(image, { srcset, sizes, address }).then(() => image, () => {
      // Try again the next time.
      decodedImages.delete(url);
      return image;
    });
    decodedImages.set(url, image);
  }
  return decodedImages.get(url)!;
};

// The photos of the gallery come in two sizes, and the browser takes the one that fits the window.
// private-photos.mts gives its links a function that decrypts the photo.
const loadLarge = (link: HTMLAnchorElement) => loadImage(link.href, link.decryptPhoto ? { address: link.decryptPhoto("large") } : link.dataset);

const thumbnailUrl = (link: HTMLAnchorElement) => {
  const thumbnail = link.querySelector("img")!;
  return link.decryptPhoto ? `${link.href}-thumbnail` : thumbnail.currentSrc || thumbnail.src;
};

const loadThumbnail = (link: HTMLAnchorElement) => loadImage(thumbnailUrl(link), { address: link.decryptPhoto?.("thumbnail") });

const keepOnlyImages = (urls: Set<string>) => {
  for (const url of decodedImages.keys()) if (!urls.has(url)) decodedImages.delete(url);
};

const placeImage = (image: HTMLImageElement, link: HTMLAnchorElement) => {
  const { width, height } = link.dataset;
  image.alt = link.querySelector("img")!.alt;
  image.style.setProperty("--ratio", String(Number(width) / Number(height)));
  // Screenshots would look soft above their own size.
  if (zoomButton) image.style.setProperty("--max-width", `${width}px`);
  if (!figure.querySelector("img")) figure.prepend(document.createElement("img"));
  if (figure.firstElementChild !== image) figure.querySelector("img")!.replaceWith(image);
};

const resetOriginal = () => {
  originalDownload.abort();
  originalDownload = new AbortController();
  if (!originalLink) return;
  originalLink.removeAttribute("aria-busy");
  originalLink.textContent = "Original";
};

// A private photo has no address of its own: it is downloaded and decrypted first.
const openPrivateOriginal = async (link: HTMLAnchorElement) => {
  if (originalLink!.hasAttribute("aria-busy")) return;
  const { signal } = originalDownload;
  const showProgress = (share: number) => { originalLink!.textContent = `Loading ${Math.floor(share * 100)}%`; };
  originalLink!.setAttribute("aria-busy", "true");
  showProgress(0);
  const address = await link.decryptPhoto!("original", { signal, onProgress: showProgress }).catch(() => undefined);
  if (signal.aborted) return;
  resetOriginal();
  if (address) location.assign(address);
  else originalLink!.textContent = "Original (could not be loaded)";
};

const updateDetails = (index: number, link: HTMLAnchorElement) => {
  resetOriginal();
  position.textContent = `${index + 1} of ${links.length}`;
  if (caption) {
    caption.textContent = link.dataset.caption!;
    original!.hidden = !link.dataset.original;
    originalLink!.href = link.dataset.original ?? "";
    // Set with the href: html-validate rejects rel on a link without one.
    originalLink!.rel = link.decryptPhoto ? "" : "external";
  }
  // Read first: older browsers drop the focus as soon as the button is disabled.
  const focused = document.activeElement as HTMLButtonElement | null;
  previousButton.disabled = index === 0;
  nextButton.disabled = index === links.length - 1;
  if (focused?.disabled) closeButton.focus();
};

const preloadNeighbours = (index: number, link: HTMLAnchorElement) => {
  const neighbours = [links[index - 1], links[index + 1]].filter(Boolean) as HTMLAnchorElement[];
  keepOnlyImages(new Set([link.href, thumbnailUrl(link), ...neighbours.map((neighbour) => neighbour.href)]));
  for (const neighbour of neighbours) loadLarge(neighbour);
};

const isMagnified = () => dialog.hasAttribute("data-magnified");

const setMagnified = (magnified: boolean) => {
  dialog.toggleAttribute("data-magnified", magnified);
  const label = magnified ? "Zoom out" : "Zoom in";
  zoomButton!.setAttribute("aria-label", label);
  zoomButton!.title = label;
};

// Back to the fitted size, and offer zooming only if it makes a difference.
const resetZoom = () => {
  if (!zoomButton || !dialog.open) return;
  setMagnified(false);
  const fitted = figure.querySelector("img")!.clientWidth;
  const magnified = Math.min(Number(links[currentIndex]!.dataset.width), fitted * MAX_MAGNIFICATION);
  dialog.style.setProperty("--magnified-width", `${magnified}px`);
  const canMagnify = magnified >= fitted * MIN_MAGNIFICATION;
  dialog.toggleAttribute("data-can-magnify", canMagnify);
  if (!canMagnify && document.activeElement === zoomButton) closeButton.focus();
  zoomButton.hidden = !canMagnify;
};

const stopAnimations = (image: Element) => image.getAnimations().forEach((animation) => animation.cancel());

// A fade goes on, or the photo would flash.
const stopMoving = (image: Element) => {
  for (const animation of image.getAnimations()) if (animation.id !== FADE) animation.cancel();
};

// Also waits for an animation that replaced the first one.
const animationsEnd = async (image: Element): Promise<void> => {
  const animations = image.getAnimations();
  if (!animations.length) return;
  await Promise.allSettled(animations.map(({ finished }) => finished));
  await animationsEnd(image);
};

const horizontalShift = (transform: string) => new DOMMatrix(transform).m41;

const fittedTransform = (image: Element) => getComputedStyle(image).transform;

const transformOnto = (image: Element, target: Box) => {
  const from = image.getBoundingClientRect();
  const x = target.left + target.width / 2 - from.left - from.width / 2;
  const y = target.top + target.height / 2 - from.top - from.height / 2;
  const scale = Math.max(target.width / from.width, target.height / from.height);
  return String(new DOMMatrix(fittedTransform(image)).translate(x, y).rotate(target.tilt ?? 0).scale(scale));
};

// Time and curve come from the CSS, so photo and page move as one. The time is 0 with reduced motion.
const timing = () => {
  const { transitionDuration, transitionTimingFunction } = getComputedStyle(dialog);
  return { duration: parseFloat(transitionDuration) * 1000, easing: transitionTimingFunction };
};

const animatePhoto = (keyframesFrom: (image: Element) => PropertyIndexedKeyframes) => {
  const image = figure.querySelector("img")!;
  const { duration, easing } = timing();
  if (!duration || !image.clientWidth) return undefined;
  stopMoving(image);
  return image.animate(keyframesFrom(image), { duration, easing });
};

const growFrom = (box: Box) => animatePhoto((image) => ({ transform: [transformOnto(image, box), fittedTransform(image)] }));
const shrinkTo = (box: Box) => animatePhoto((image) => ({ transform: [fittedTransform(image), transformOnto(image, box)] }));

// The photos of the gallery hang askew, so their bounding boxes are larger than they are.
const thumbnailBox = () => {
  const thumbnail = links[currentIndex]!.querySelector("img")!;
  const { left, top, width, height } = thumbnail.getBoundingClientRect();
  const { offsetWidth, offsetHeight } = thumbnail;
  const { a, b } = new DOMMatrix(getComputedStyle(links[currentIndex]!.parentElement!).transform);
  return {
    left: left + (width - offsetWidth) / 2,
    top: top + (height - offsetHeight) / 2,
    width: offsetWidth,
    height: offsetHeight,
    tilt: (Math.atan2(b, a) * 180) / Math.PI,
  };
};

const removeLeaving = () => {
  for (const image of figure.querySelectorAll(".leaving")) {
    stopAnimations(image);
    image.classList.remove("leaving");
    image.remove();
  }
};

const dragBy = (distance: number) => {
  if (distance) dialog.style.setProperty("--drag", `${distance}px`);
  else dialog.style.removeProperty("--drag");
};

const slide = (image: Element, from: Look, to: Look) => {
  image.animate({ opacity: [from.opacity, to.opacity] as string[] }, { ...timing(), id: FADE });
  return image.animate({ transform: [from.transform, to.transform] }, timing());
};

// The old photo leaves from where the finger let go of it, while the next one comes in from the other side.
const turnPage = (oldImage: HTMLImageElement, start: Look, direction: number) => {
  const image = figure.querySelector("img")!;
  dragBy(0);
  const place = fittedTransform(image);
  const shifted = (distance: number) => `translateX(${distance}px) ${place}`;
  const dragged = horizontalShift(start.transform) - horizontalShift(place);
  oldImage.classList.add("leaving");
  oldImage.alt = "";
  // Before the caption, which stays on top of both.
  image.after(oldImage);
  slide(oldImage, start, { transform: shifted(dragged - direction * PAGING_SHIFT * 2), opacity: 0 }).finished.then(removeLeaving, () => {});
  slide(image, { transform: shifted(direction * PAGING_SHIFT), opacity: 0 }, { transform: place, opacity: 1 });
};

// Keeps the given point of the image where it is; without one, the center.
const toggleZoom = ({ x, y }: Point = { x: dialog.clientWidth / 2, y: dialog.clientHeight / 2 }) => {
  if (isClosing()) return;
  const image = figure.querySelector("img")!;
  stopMoving(image);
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

// A photo that still slides stays under the finger that catches it. Returns how far it is from its place.
// One that still grows or shrinks cannot be caught yet: it would jump to its full size.
const catchPhoto = () => {
  const image = figure.querySelector("img")!;
  const { a: scale, m41: caughtAt } = new DOMMatrix(fittedTransform(image));
  if (Math.abs(scale - 1) > 0.01) return undefined;
  stopMoving(image);
  return caughtAt - horizontalShift(fittedTransform(image));
};

const letGo = () => {
  swipeStart = null;
  const box = figure.querySelector("img")!.getBoundingClientRect();
  dragBy(0);
  growFrom(box);
};

const openDialog = () => {
  // The page is still covered then, and a fade would uncover it.
  const isLinked = dialog.toggleAttribute("data-opened-by-link", root.hasAttribute("data-opening-photo"));
  dialog.showModal();
  root.dataset.lightboxOpen = "";
  placeControls();
  if (!isLinked) growFrom(thumbnailBox());
  resetZoom();
};

const changePhoto = (image: HTMLImageElement, link: HTMLAnchorElement, direction: number) => {
  removeLeaving();
  const oldImage = figure.querySelector("img")!;
  const { transform, opacity } = getComputedStyle(oldImage);
  const canSlide = direction !== 0 && !isMagnified() && timing().duration > 0;
  placeImage(image, link);
  resetZoom();
  if (canSlide) turnPage(oldImage, { transform, opacity }, direction);
  else dragBy(0);
};

const isClosing = () => dialog.hasAttribute("data-closing");

const showLargeWhenLoaded = async (large: LoadedImage, link: HTMLAnchorElement, request: number) => {
  await large.ready;
  // Replacing the photo while it moves would make it jump.
  await animationsEnd(figure.querySelector("img")!);
  if (request === latestRequest) placeImage(large, link);
};

const show = async (index: number) => {
  const link = links[index];
  if (!link || isClosing()) return;

  const request = ++latestRequest;
  const large = loadLarge(link);
  const thumbnail = loadThumbnail(link);
  const firstReady = await Promise.race([large.ready, thumbnail.ready]);
  if (request !== latestRequest) return;

  const direction = Math.sign(index - currentIndex);
  currentIndex = index;
  if (dialog.open) changePhoto(firstReady, link, direction);
  else placeImage(firstReady, link);
  updateDetails(index, link);
  if (link.id) history.replaceState(null, "", `${location.pathname}${location.search}#${link.id}`);
  if (!dialog.open) openDialog();
  root.removeAttribute("data-opening-photo");
  preloadNeighbours(index, link);
  if (firstReady !== large) await showLargeWhenLoaded(large, link, request);
};

// Without @property (before Firefox 128) lengths come back as written, not in px.
const lengthOf = (style: CSSStyleDeclaration, name: string) => {
  const value = style.getPropertyValue(name).trim();
  const rem = value.endsWith("rem") ? parseFloat(getComputedStyle(root).fontSize) : 1;
  return parseFloat(value) * rem || 0;
};

// Decided for the widest photo, so the buttons stay put while paging.
const placeControls = () => {
  if (!dialog.open) return;
  const widest = Math.max(...links.map((link) => Number(link.dataset.width) / Number(link.dataset.height)));
  const maxWidth = zoomButton ? Math.max(...links.map((link) => Number(link.dataset.width))) : Infinity;
  const style = getComputedStyle(dialog);
  const inset = Math.max(lengthOf(style, "--safe-left"), lengthOf(style, "--safe-right"));
  const { clientWidth: width, clientHeight: height } = dialog;
  const room = (width - Math.min(width, height * widest, maxWidth)) / 2 - inset;
  dialog.style.setProperty("--widest", String(widest));
  dialog.dataset.controls = links.length === 1 || room >= lengthOf(style, "--control") ? "side" : "below";
};

// The focus returns to the photo later, which would move the page under it if it were not in view.
const bringIntoView = (link: HTMLAnchorElement) => {
  const { top, bottom } = link.getBoundingClientRect();
  const headerEnd = document.querySelector(".site-header")!.getBoundingClientRect().bottom;
  const isWhereItWasOpened = link === openedLink && top >= headerEnd && bottom <= innerHeight;
  if (!isWhereItWasOpened) link.scrollIntoView({ block: "center" });
};

// Closes the dialog once the photo is back on its thumbnail. A second call closes at once.
const close = () => {
  const isSecondCall = isClosing();
  dialog.dataset.closing = "";
  latestRequest += 1; // A photo that is still loading comes too late.
  swipeStart = null;
  removeLeaving();
  bringIntoView(links[currentIndex]!);
  const shrinking = !isSecondCall && shrinkTo(thumbnailBox());
  if (!shrinking) {
    dialog.close();
    return;
  }
  const end = () => dialog.close();
  shrinking.finished.then(end, end);
};

const open = (link: HTMLAnchorElement) => {
  openedLink = link;
  links = visibleLinks();
  // Room for the longest count, so the arrows next to it stay put.
  position.style.minInlineSize = `${`${links.length} of ${links.length}`.length}ch`;
  nav.hidden = links.length === 1;
  void show(links.indexOf(link));
};

const openFromHash = () => {
  const link = visibleLinks().find((candidate) => `#${candidate.id}` === location.hash);
  if (link) open(link);
  else root.removeAttribute("data-opening-photo");
};

const hasModifier = (event: MouseEvent) => event.metaKey || event.ctrlKey || event.shiftKey || event.altKey;

document.addEventListener("click", (event) => {
  const link = (event.target as Element).closest<HTMLAnchorElement>(".gallery a, .post-image");
  if (!link || hasModifier(event)) return;
  event.preventDefault();
  open(link);
});

previousButton.addEventListener("click", () => show(currentIndex - 1));
nextButton.addEventListener("click", () => show(currentIndex + 1));
closeButton.addEventListener("click", close);
// Not on the link itself: Lighthouse reports links with a listener but no address as not crawlable.
original?.addEventListener("click", (event) => {
  const link = links[currentIndex];
  if (event.target !== originalLink || !link!.decryptPhoto || hasModifier(event)) return;
  event.preventDefault();
  void openPrivateOriginal(link!);
});

zoomButton?.addEventListener("click", () => toggleZoom());

const SCROLL_STEPS: Record<string, [number, number]> = { ArrowLeft: [-80, 0], ArrowRight: [80, 0], ArrowUp: [0, -80], ArrowDown: [0, 80] };

dialog.addEventListener("keydown", (event) => {
  if (isMagnified() && event.key in SCROLL_STEPS) {
    event.preventDefault();
    figure.scrollBy(...SCROLL_STEPS[event.key]!);
    return;
  }
  const target = { ArrowLeft: currentIndex - 1, ArrowRight: currentIndex + 1, Home: 0, End: links.length - 1 }[event.key];
  if (target === undefined) return;
  event.preventDefault();
  void show(target);
});

const isPinchZoomed = () => (window.visualViewport?.scale ?? 1) > 1.01;
const isPannable = () => isPinchZoomed() || isMagnified();
window.visualViewport?.addEventListener("resize", () => {
  dialog.toggleAttribute("data-zoomed", isPinchZoomed());
  const image = figure.querySelector("img");
  // Lets the browser swap in the largest file.
  if (isPinchZoomed() && image?.srcset) image.sizes = `${links[currentIndex]!.dataset.width}px`;
});

// After a drag it did not scroll, Chrome on Android drops the next tap's click.
dialog.addEventListener(
  "touchmove",
  (event) => {
    if (event.touches.length === 1 && !isPannable()) event.preventDefault();
  },
  { passive: false },
);

const swipeDistance = (event: PointerEvent) => {
  if (!swipeStart) return 0;
  const dx = event.clientX - swipeStart.x;
  return Math.abs(dx) > Math.abs(event.clientY - swipeStart.y) ? dx : 0;
};

dialog.addEventListener("pointerdown", (event) => {
  // A second finger ends the swipe and starts to zoom.
  if (swipeStart) letGo();
  swipeStart = event.pointerType !== "mouse" && event.isPrimary && !isPannable() ? { x: event.clientX, y: event.clientY } : null;
});
dialog.addEventListener("pointermove", (event) => {
  if (!swipeStart) return;
  const distance = swipeDistance(event);
  if (distance) swipeStart.shift ??= catchPhoto();
  const hasNext = links[currentIndex + (distance < 0 ? 1 : -1)];
  dragBy((swipeStart.shift ?? 0) + (hasNext ? distance : distance / 4));
});
dialog.addEventListener("pointercancel", () => {
  if (swipeStart) letGo();
});
dialog.addEventListener("pointerup", (event) => {
  const distance = swipeDistance(event);
  const next = currentIndex + (distance < 0 ? 1 : -1);
  const wasCaught = Boolean(swipeStart?.shift);
  swipeStart = null;
  if (Math.abs(distance) > SWIPE_DISTANCE && links[next]) void show(next);
  else if (distance || wasCaught) letGo();
});

dialog.addEventListener("click", (event) => {
  if (event.target === dialog || event.target === figure) close();
  else if ((event.target as Element).matches("img") && dialog.hasAttribute("data-can-magnify")) toggleZoom({ x: event.clientX, y: event.clientY });
});

// Escape and the back gesture on Android.
dialog.addEventListener("cancel", (event) => {
  event.preventDefault();
  close();
});

dialog.addEventListener("close", () => {
  latestRequest += 1;
  delete root.dataset.lightboxOpen;
  delete dialog.dataset.closing;
  resetOriginal();
  stopAnimations(figure.querySelector("img")!);
  dragBy(0);
  dialog.removeAttribute("data-opened-by-link");
  const link = links[currentIndex];
  if (link?.id && location.hash === `#${link.id}`) history.replaceState(null, "", location.pathname + location.search);
  if (zoomButton) setMagnified(false);
  link?.focus();
});

addEventListener("resize", () => {
  placeControls();
  resetZoom();
});
addEventListener("hashchange", openFromHash);
dialog.dataset.ready = "";
openFromHash();

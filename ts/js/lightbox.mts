import { find, findAll, findAround } from "./elements.mjs";

interface LoadedImage {
  image: HTMLImageElement;
  ready: Promise<HTMLImageElement>;
}

interface ImageSource {
  srcset?: string | undefined;
  sizes?: string | undefined;
  address?: string | Promise<string> | undefined;
}

interface Point {
  x: number;
  y: number;
}

// A strip of tape on an entry of the gallery, seen from the middle of the photo.
interface Tape {
  item: Element;
  transform: string;
}

type Box = Pick<DOMRect, "left" | "top" | "width" | "height"> & { tilt?: number; tape?: Tape | undefined };
type Look = Pick<CSSStyleDeclaration, "transform" | "opacity">;

const SWIPE_DISTANCE = 50;
const PAGING_SHIFT = 64;
// Of the smaller size for the viewer, see private-photos/manage.sh.
const MEDIUM_WIDTH = 1600;
const MAX_MAGNIFICATION = 2.5;
const MIN_MAGNIFICATION = 1.15;
const FADE = "fade";

const root = document.documentElement;
const dialog = find(HTMLDialogElement, ".lightbox");
const figure = find(HTMLElement, "figure", dialog);
const position = find(HTMLElement, ".lightbox-position", dialog);
const closeButton = find(HTMLButtonElement, ".lightbox-close", dialog);
const nav = find(HTMLElement, ".lightbox-nav", dialog);
const previousButton = find(HTMLButtonElement, ".lightbox-prev", dialog);
const nextButton = find(HTMLButtonElement, ".lightbox-next", dialog);
// Only in the gallery.
const [caption] = findAll(HTMLElement, ".lightbox-caption", dialog);
const [original] = findAll(HTMLElement, ".lightbox-original", dialog);
const [originalLink] = findAll(HTMLAnchorElement, ".lightbox-original a", dialog);
const [playButton] = findAll(HTMLButtonElement, ".lightbox-play", dialog);
// Only in posts.
const [zoomButton] = findAll(HTMLButtonElement, ".lightbox-zoom", dialog);

let links: HTMLAnchorElement[] = [];
let currentIndex = -1;
let openedLink: HTMLAnchorElement | null = null;
let latestRequest = 0;
let swipeStart: (Point & { shift?: number | undefined }) | null = null;
let originalDownload = new AbortController();
let playing = new AbortController();
// Where a video goes on after it could not be loaded.
let resumeAt = 0;

const pinchZoom = (): number => window.visualViewport?.scale ?? 1;
const visibleLinks = (): HTMLAnchorElement[] => findAll(HTMLAnchorElement, ".gallery > :not([hidden]) > a, .post-image");
const thumbnailIn = (link: HTMLAnchorElement): HTMLImageElement => find(HTMLImageElement, "img", link);
const shownImage = (): HTMLImageElement => find(HTMLImageElement, "img", figure);

const decodedImages = new Map<string, LoadedImage>();

const load = async (image: HTMLImageElement, { srcset = "", sizes = "", address = "" }: ImageSource): Promise<void> => {
  if (srcset !== "") Object.assign(image, { sizes, srcset });
  image.src = await address;
  await image.decode();
};

const loadImage = (url: string, { srcset, sizes, address = url }: ImageSource = {}): LoadedImage => {
  const known = decodedImages.get(url);
  if (known) return known;
  const image = new Image();
  const ready = load(image, { srcset, sizes, address }).then(() => image, () => {
    // Try again the next time.
    decodedImages.delete(url);
    return image;
  });
  const loaded: LoadedImage = { image, ready };
  decodedImages.set(url, loaded);
  return loaded;
};

// The photos of the gallery come in two sizes, and the browser takes the one that fits the window.
// private-photos.mts gives its links a function that decrypts the photo.
const privateSizeFor = ({ width, height }: DOMStringMap): PhotoSize => {
  const shownWidth = Math.min(root.clientWidth, (root.clientHeight * Number(width)) / Number(height)) * pinchZoom();
  return shownWidth * devicePixelRatio > MEDIUM_WIDTH ? "large" : "medium";
};

// The link of a public video leads to the video, so take the last one of its srcset, which is the largest.
const largeAddress = ({ href, dataset }: HTMLAnchorElement): string => dataset.srcset?.split(" ").at(-2) ?? href;

const loadLarge = (link: HTMLAnchorElement): LoadedImage => {
  const { srcset, sizes } = link.dataset;
  return loadImage(link.href, link.decryptPhoto ? { address: link.decryptPhoto(privateSizeFor(link.dataset)) } : { srcset, sizes, address: largeAddress(link) });
};

// The window or the zoom can change after a photo was loaded. It never goes back to the smaller size.
const enlargePrivate = async (link: HTMLAnchorElement | undefined): Promise<void> => {
  if (!link?.decryptPhoto || privateSizeFor(link.dataset) !== "large") return;
  const [image, address] = await Promise.all([loadLarge(link).ready, link.decryptPhoto("large").catch(() => "")]);
  if (address !== "" && image.src !== address) image.src = address;
};

const shownSource = ({ currentSrc, src }: HTMLImageElement): string => (currentSrc === "" ? src : currentSrc);

const thumbnailUrl = (link: HTMLAnchorElement): string => {
  const thumbnail = thumbnailIn(link);
  return link.decryptPhoto ? `${link.href}-thumbnail` : shownSource(thumbnail);
};

const loadThumbnail = (link: HTMLAnchorElement): LoadedImage => loadImage(thumbnailUrl(link), { address: link.decryptPhoto?.("thumbnail") });

const keepOnlyImages = (urls: Set<string>): void => {
  for (const url of decodedImages.keys()) if (!urls.has(url)) decodedImages.delete(url);
};

const placeImage = (image: HTMLImageElement, link: HTMLAnchorElement): void => {
  const { width = "", height = "" } = link.dataset;
  image.alt = thumbnailIn(link).alt;
  image.style.setProperty("--ratio", String(Number(width) / Number(height)));
  // Screenshots would look soft above their own size.
  if (zoomButton) image.style.setProperty("--max-width", `${width}px`);
  if (!figure.querySelector("img")) figure.prepend(document.createElement("img"));
  if (figure.firstElementChild !== image) shownImage().replaceWith(image);
};

const resetOriginal = (): void => {
  originalDownload.abort();
  originalDownload = new AbortController();
  if (!originalLink) return;
  originalLink.removeAttribute("aria-busy");
  originalLink.textContent = "Original";
};

// The first picture stays under the player, so that the viewer can close and page with it.
const stopVideo = (): void => {
  playing.abort();
  playing = new AbortController();
  const [video] = findAll(HTMLVideoElement, "video", figure);
  if (!video) return;
  if (document.activeElement === video) closeButton.focus();
  video.remove();
};

const offerVideo = (canPlay: boolean, message = ""): void => {
  stopVideo();
  resumeAt = 0;
  if (!playButton) return;
  if (!canPlay && document.activeElement === playButton) closeButton.focus();
  playButton.hidden = !canPlay;
  playButton.setAttribute("aria-label", message === "" ? "Play the video" : message);
  find(HTMLElement, "span", playButton).textContent = message;
};

const playVideo = (): void => {
  const player = links[currentIndex]?.createPlayer?.(playing.signal);
  if (!player || !playButton) return;
  const picture = shownImage();
  player.poster = shownSource(picture);
  player.setAttribute("aria-label", picture.alt);
  player.style.setProperty("--ratio", picture.style.getPropertyValue("--ratio"));
  player.addEventListener("error", () => {
    const { currentTime } = player;
    offerVideo(true, "The video could not be loaded. Try again.");
    resumeAt = currentTime;
    playButton.focus();
  }, { signal: playing.signal });
  // Before the caption, which stays on top.
  picture.after(player);
  player.currentTime = resumeAt;
  // At once, because Safari allows sound only right after a tap. It rejects when the video is stopped again.
  player.play().catch(() => undefined);
  player.focus();
  playButton.hidden = true;
};

const saveFile = (address: string, name: string): void => {
  Object.assign(document.createElement("a"), { href: address, download: name }).click();
  // Safari asks first whether to save it.
  setTimeout(() => { URL.revokeObjectURL(address); }, 60_000);
};

// A private photo has no address of its own: it is downloaded and decrypted first.
const openPrivateOriginal = async (decryptPhoto: DecryptPhoto, shownLink: HTMLAnchorElement, videoFile?: string): Promise<void> => {
  if (shownLink.hasAttribute("aria-busy")) return;
  const { signal } = originalDownload;
  shownLink.setAttribute("aria-busy", "true");
  shownLink.textContent = "Loading…";
  const address = await decryptPhoto("original", signal, (share) => {
    if (!signal.aborted) shownLink.textContent = `Loading… ${Math.round(share * 100)}%`;
  }).catch(() => "");
  if (signal.aborted) return;
  resetOriginal();
  if (address === "") shownLink.textContent = "Original (could not be loaded)";
  else if (videoFile === undefined) location.assign(address);
  else saveFile(address, videoFile);
};

const updateCaption = (link: HTMLAnchorElement): void => {
  if (!caption || !original || !originalLink) return;
  caption.textContent = link.dataset.caption ?? "";
  original.hidden = (link.dataset.original ?? "") === "";
  originalLink.href = link.dataset.original ?? "";
  // Set with the href: html-validate rejects rel on a link without one.
  originalLink.rel = link.decryptPhoto ? "" : "external";
};

const updateDetails = (index: number, link: HTMLAnchorElement): void => {
  resetOriginal();
  offerVideo(link.createPlayer !== undefined);
  position.textContent = `${index + 1} of ${links.length}`;
  updateCaption(link);
  // Read first: Chrome 141 drops the focus as soon as the button is disabled.
  const focused = document.activeElement;
  previousButton.disabled = index === 0;
  nextButton.disabled = index === links.length - 1;
  if (focused instanceof HTMLButtonElement && focused.disabled) closeButton.focus();
};

const preloadNeighbours = (index: number, link: HTMLAnchorElement): void => {
  const neighbours = [links[index - 1], links[index + 1]].filter((neighbour) => neighbour !== undefined);
  keepOnlyImages(new Set([link.href, thumbnailUrl(link), ...neighbours.map((neighbour) => neighbour.href)]));
  for (const neighbour of neighbours) loadLarge(neighbour);
};

const isMagnified = (): boolean => dialog.hasAttribute("data-magnified");

const setMagnified = (magnified: boolean): void => {
  dialog.toggleAttribute("data-magnified", magnified);
  if (!zoomButton) return;
  const label = magnified ? "Zoom out" : "Zoom in";
  zoomButton.setAttribute("aria-label", label);
  zoomButton.title = label;
};

// Back to the fitted size, and offer zooming only if it makes a difference.
const resetZoom = (): void => {
  if (!zoomButton || !dialog.open) return;
  setMagnified(false);
  const fitted = shownImage().clientWidth;
  const magnified = Math.min(Number(links[currentIndex]?.dataset.width), fitted * MAX_MAGNIFICATION);
  dialog.style.setProperty("--magnified-width", `${magnified}px`);
  const canMagnify = magnified >= fitted * MIN_MAGNIFICATION;
  dialog.toggleAttribute("data-can-magnify", canMagnify);
  if (!canMagnify && document.activeElement === zoomButton) closeButton.focus();
  zoomButton.hidden = !canMagnify;
};

const stopAnimations = (image: Element): void => { image.getAnimations().forEach((animation) => { animation.cancel(); }); };

// A fade goes on, or the photo would flash.
const stopMoving = (image: Element): void => {
  for (const animation of image.getAnimations()) if (animation.id !== FADE) animation.cancel();
};

// Also waits for an animation that replaced the first one.
const animationsEnd = async (image: Element): Promise<void> => {
  const animations = image.getAnimations();
  if (animations.length === 0) return;
  await Promise.allSettled(animations.map(({ finished }) => finished));
  await animationsEnd(image);
};

const horizontalShift = (transform: string): number => new DOMMatrix(transform).m41;

const fittedTransform = (image: Element): string => getComputedStyle(image).transform;

const transformOnto = (image: Element, target: Box): string => {
  const from = image.getBoundingClientRect();
  const x = target.left + target.width / 2 - from.left - from.width / 2;
  const y = target.top + target.height / 2 - from.top - from.height / 2;
  const scale = Math.max(target.width / from.width, target.height / from.height);
  return String(new DOMMatrix(fittedTransform(image)).translate(x, y).rotate(target.tilt ?? 0).scale(scale));
};

// Time and curve come from the CSS, so photo and page move as one. The time is 0 with reduced motion.
const timing = (): { duration: number; easing: string } => {
  const { transitionDuration, transitionTimingFunction } = getComputedStyle(dialog);
  return { duration: Number.parseFloat(transitionDuration) * 1000, easing: transitionTimingFunction };
};

const removeTape = (): void => {
  for (const strip of figure.querySelectorAll(".lightbox-tape")) strip.remove();
  for (const item of document.querySelectorAll("[data-untaped]")) item.removeAttribute("data-untaped");
};

// The viewer covers the page: tape on the page would only come up again once the viewer has closed.
const moveTapeTo = (image: Element, { item }: Tape): HTMLElement => {
  const strip = document.createElement("span");
  strip.className = "lightbox-tape";
  image.after(strip);
  item.setAttribute("data-untaped", "");
  return strip;
};

const animatePhoto = (box: Box, isShrinking: boolean): Animation | undefined => {
  const image = shownImage();
  const { duration, easing } = timing();
  if (!(duration > 0) || image.clientWidth === 0) return undefined;
  stopMoving(image);
  removeTape();
  const onThumbnail = transformOnto(image, box);
  const fitted = fittedTransform(image);
  const inOrder = <T,>(small: T, large: T): T[] => (isShrinking ? [large, small] : [small, large]);
  const photoMove = image.animate({ transform: inOrder(onThumbnail, fitted) }, { duration, easing });
  if (box.tape) {
    const strip = moveTapeTo(image, box.tape);
    const { a, b } = new DOMMatrix(onThumbnail);
    const onPhoto = `scale(${1 / Math.hypot(a, b)}) ${box.tape.transform}`;
    strip.animate({ transform: inOrder(`${onThumbnail} ${onPhoto}`, `${fitted} ${onPhoto}`), opacity: inOrder(1, 0) }, { duration, easing });
    const end = (): void => { if (strip.isConnected) removeTape(); };
    photoMove.finished.then(end, end);
  }
  return photoMove;
};

const growFrom = (box: Box): Animation | undefined => animatePhoto(box, false);
const shrinkTo = (box: Box): Animation | undefined => animatePhoto(box, true);

const tapeOn = (item: Element): Tape => {
  const { width, height } = getComputedStyle(item);
  const tape = getComputedStyle(item, "::before");
  const middle = (start: string, size: string, whole: string): number => Number.parseFloat(start) + (Number.parseFloat(size) - Number.parseFloat(whole)) / 2;
  const x = middle(tape.left, tape.width, width);
  const y = middle(tape.top, tape.height, height);
  return { item, transform: `translate(${x}px, ${y}px) ${tape.transform}` };
};

// The photos of the gallery hang askew, so their bounding boxes are larger than they are.
const thumbnailBox = (link: HTMLAnchorElement): Box => {
  const thumbnail = thumbnailIn(link);
  const { left, top, width, height } = thumbnail.getBoundingClientRect();
  const { offsetWidth, offsetHeight } = thumbnail;
  const { a, b } = new DOMMatrix(getComputedStyle(link.parentElement ?? link).transform);
  const item = link.closest(".gallery > li");
  return {
    left: left + (width - offsetWidth) / 2,
    top: top + (height - offsetHeight) / 2,
    width: offsetWidth,
    height: offsetHeight,
    tilt: (Math.atan2(b, a) * 180) / Math.PI,
    tape: item ? tapeOn(item) : undefined,
  };
};

const removeLeaving = (): void => {
  for (const image of figure.querySelectorAll(".leaving")) {
    stopAnimations(image);
    image.classList.remove("leaving");
    image.remove();
  }
};

const dragBy = (distance: number): void => {
  if (distance === 0) dialog.style.removeProperty("--drag");
  else dialog.style.setProperty("--drag", `${distance}px`);
};

const slide = (image: Element, from: Look, to: Look): Animation => {
  image.animate({ opacity: [from.opacity, to.opacity] }, { ...timing(), id: FADE });
  return image.animate({ transform: [from.transform, to.transform] }, timing());
};

// The old photo leaves from where the finger let go of it, while the next one comes in from the other side.
const turnPage = (oldImage: HTMLImageElement, start: Look, direction: number): void => {
  const image = shownImage();
  dragBy(0);
  const place = fittedTransform(image);
  const shifted = (distance: number): string => `translateX(${distance}px) ${place}`;
  const dragged = horizontalShift(start.transform) - horizontalShift(place);
  oldImage.classList.add("leaving");
  oldImage.alt = "";
  // Before the caption, which stays on top of both.
  image.after(oldImage);
  slide(oldImage, start, { transform: shifted(dragged - direction * PAGING_SHIFT * 2), opacity: "0" }).finished.then(removeLeaving, () => undefined);
  slide(image, { transform: shifted(direction * PAGING_SHIFT), opacity: "0" }, { transform: place, opacity: "1" });
};

// Keeps the given point of the image where it is; without one, the center.
const toggleZoom = ({ x, y }: Point = { x: dialog.clientWidth / 2, y: dialog.clientHeight / 2 }): void => {
  if (isClosing()) return;
  const image = shownImage();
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
const catchPhoto = (): number | undefined => {
  const image = shownImage();
  const { a: scale, m41: caughtAt } = new DOMMatrix(fittedTransform(image));
  if (Math.abs(scale - 1) > 0.01) return undefined;
  stopMoving(image);
  return caughtAt - horizontalShift(fittedTransform(image));
};

const letGo = (): void => {
  swipeStart = null;
  const box = shownImage().getBoundingClientRect();
  dragBy(0);
  growFrom(box);
};

const openDialog = (link: HTMLAnchorElement): void => {
  // The page is still covered then, and a fade would uncover it.
  const isLinked = dialog.toggleAttribute("data-opened-by-link", root.hasAttribute("data-opening-photo"));
  dialog.showModal();
  placeControls();
  if (!isLinked) growFrom(thumbnailBox(link));
  resetZoom();
};

const changePhoto = (image: HTMLImageElement, link: HTMLAnchorElement, direction: number): void => {
  removeLeaving();
  removeTape();
  const oldImage = shownImage();
  const { transform, opacity } = getComputedStyle(oldImage);
  const canSlide = direction !== 0 && !isMagnified() && timing().duration > 0;
  placeImage(image, link);
  resetZoom();
  if (canSlide) turnPage(oldImage, { transform, opacity }, direction);
  else dragBy(0);
};

const isClosing = (): boolean => dialog.hasAttribute("data-closing");

const showLargeWhenLoaded = async (large: LoadedImage, link: HTMLAnchorElement, request: number): Promise<void> => {
  const image = await large.ready;
  // Replacing the photo while it moves would make it jump.
  await animationsEnd(shownImage());
  if (request === latestRequest) placeImage(image, link);
};

const show = async (index: number): Promise<void> => {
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
  if (link.id !== "") history.replaceState(null, "", `${location.pathname}${location.search}#${link.id}`);
  if (!dialog.open) openDialog(link);
  root.removeAttribute("data-opening-photo");
  preloadNeighbours(index, link);
  if (firstReady !== large.image) await showLargeWhenLoaded(large, link, request);
  if (request === latestRequest) await enlargePrivate(link);
};

const lengthOf = (style: CSSStyleDeclaration, name: string): number => Number.parseFloat(style.getPropertyValue(name));

// Decided for the widest photo, so the buttons stay put while paging.
const placeControls = (): void => {
  if (!dialog.open) return;
  const widest = Math.max(...links.map((link) => Number(link.dataset.width) / Number(link.dataset.height)));
  const maxWidth = zoomButton ? Math.max(...links.map((link) => Number(link.dataset.width))) : Infinity;
  const style = getComputedStyle(dialog);
  // The button is as large as the others, plus the safe area.
  const control = closeButton.offsetHeight - lengthOf(style, "--safe-top");
  const inset = Math.max(lengthOf(style, "--safe-left"), lengthOf(style, "--safe-right"));
  const { clientWidth: width, clientHeight: height } = dialog;
  const room = (width - Math.min(width, height * widest, maxWidth)) / 2 - inset;
  dialog.style.setProperty("--widest", String(widest));
  dialog.dataset.controls = links.length === 1 || room >= control ? "side" : "below";
};

// The focus returns to the photo later, which would move the page under it if it were not in view.
const bringIntoView = (link: HTMLAnchorElement): void => {
  const { top, bottom } = link.getBoundingClientRect();
  const headerEnd = find(HTMLElement, ".site-header").getBoundingClientRect().bottom;
  const isWhereItWasOpened = link === openedLink && top >= headerEnd && bottom <= innerHeight;
  if (!isWhereItWasOpened) link.scrollIntoView({ block: "center" });
};

// Closes the dialog once the photo is back on its thumbnail. A second call closes at once.
const close = (): void => {
  const isSecondCall = isClosing();
  dialog.dataset.closing = "";
  latestRequest += 1; // A photo that is still loading comes too late.
  swipeStart = null;
  removeLeaving();
  offerVideo(false);
  const link = links[currentIndex];
  if (link) bringIntoView(link);
  const shrinking = link && !isSecondCall ? shrinkTo(thumbnailBox(link)) : undefined;
  if (!shrinking) {
    dialog.close();
    return;
  }
  const end = (): void => { dialog.close(); };
  shrinking.finished.then(end, end);
};

const open = (link: HTMLAnchorElement): void => {
  openedLink = link;
  links = visibleLinks();
  // Room for the longest count, so the arrows next to it stay put.
  position.style.minInlineSize = `${`${links.length} of ${links.length}`.length}ch`;
  nav.hidden = links.length === 1;
  void show(links.indexOf(link));
};

const openFromHash = (): void => {
  const link = visibleLinks().find((candidate) => `#${candidate.id}` === location.hash);
  if (link) open(link);
  else root.removeAttribute("data-opening-photo");
};

const hasModifier = (event: MouseEvent): boolean => event.metaKey || event.ctrlKey || event.shiftKey || event.altKey;

document.addEventListener("click", (event) => {
  const link = findAround(HTMLAnchorElement, event, ".gallery a, .post-image");
  if (!link || hasModifier(event)) return;
  event.preventDefault();
  open(link);
});

previousButton.addEventListener("click", () => { void show(currentIndex - 1); });
nextButton.addEventListener("click", () => { void show(currentIndex + 1); });
closeButton.addEventListener("click", close);
// Not on the link itself: Lighthouse reports links with a listener but no address as not crawlable.
original?.addEventListener("click", (event) => {
  const { decryptPhoto, dataset } = links[currentIndex] ?? {};
  if (!originalLink || event.target !== originalLink || !decryptPhoto || hasModifier(event)) return;
  event.preventDefault();
  void openPrivateOriginal(decryptPhoto, originalLink, dataset?.file);
});

zoomButton?.addEventListener("click", () => { toggleZoom(); });
playButton?.addEventListener("click", playVideo);

const SCROLL_STEPS: Record<string, [number, number]> = { ArrowLeft: [-80, 0], ArrowRight: [80, 0], ArrowUp: [0, -80], ArrowDown: [0, 80] };

// The controls of a player have their own keys and gestures.
const isInPlayer = ({ target }: Event): boolean => target instanceof HTMLVideoElement;

// On the whole page, because after a link to a photo, the browser moves the focus out of the open viewer.
document.addEventListener("keydown", (event) => {
  if (!dialog.open || isInPlayer(event)) return;
  const step = SCROLL_STEPS[event.key];
  if (isMagnified() && step) {
    event.preventDefault();
    figure.scrollBy(...step);
    return;
  }
  const target = { ArrowLeft: currentIndex - 1, ArrowRight: currentIndex + 1, Home: 0, End: links.length - 1 }[event.key];
  if (target === undefined) return;
  event.preventDefault();
  void show(target);
});

const isPinchZoomed = (): boolean => pinchZoom() > 1.01;
const isPannable = (): boolean => isPinchZoomed() || isMagnified();
window.visualViewport?.addEventListener("resize", () => {
  dialog.toggleAttribute("data-zoomed", isPinchZoomed());
  const image = figure.querySelector("img");
  const link = links[currentIndex];
  if (!isPinchZoomed() || !image || !link) return;
  void enlargePrivate(link);
  // Lets the browser swap in the largest file.
  if (image.srcset !== "") image.sizes = `${link.dataset.width ?? ""}px`;
});

// After a drag it did not scroll, Chrome on Android drops the next tap's click.
dialog.addEventListener(
  "touchmove",
  (event) => {
    if (event.touches.length === 1 && !isPannable() && !isInPlayer(event)) event.preventDefault();
  },
  { passive: false },
);

const swipeDistance = (event: PointerEvent): number => {
  if (!swipeStart) return 0;
  const dx = event.clientX - swipeStart.x;
  return Math.abs(dx) > Math.abs(event.clientY - swipeStart.y) ? dx : 0;
};

dialog.addEventListener("pointerdown", (event) => {
  // A second finger ends the swipe and starts to zoom.
  if (swipeStart) letGo();
  swipeStart = event.pointerType !== "mouse" && event.isPrimary && !isPannable() && !isInPlayer(event) ? { x: event.clientX, y: event.clientY } : null;
});
dialog.addEventListener("pointermove", (event) => {
  if (!swipeStart) return;
  const distance = swipeDistance(event);
  if (distance !== 0) swipeStart.shift ??= catchPhoto();
  const hasNext = links[currentIndex + (distance < 0 ? 1 : -1)];
  dragBy((swipeStart.shift ?? 0) + (hasNext ? distance : distance / 4));
});
dialog.addEventListener("pointercancel", () => {
  if (swipeStart) letGo();
});
dialog.addEventListener("pointerup", (event) => {
  const distance = swipeDistance(event);
  const next = currentIndex + (distance < 0 ? 1 : -1);
  const wasCaught = (swipeStart?.shift ?? 0) !== 0;
  swipeStart = null;
  if (Math.abs(distance) > SWIPE_DISTANCE && links[next]) void show(next);
  else if (distance !== 0 || wasCaught) letGo();
});

dialog.addEventListener("click", (event) => {
  if (event.target === dialog || event.target === figure) close();
  else if (event.target instanceof HTMLImageElement && dialog.hasAttribute("data-can-magnify")) toggleZoom({ x: event.clientX, y: event.clientY });
});

// Escape and the back gesture on Android.
dialog.addEventListener("cancel", (event) => {
  event.preventDefault();
  close();
});

dialog.addEventListener("close", () => {
  latestRequest += 1;
  delete dialog.dataset.closing;
  resetOriginal();
  stopAnimations(shownImage());
  dragBy(0);
  dialog.removeAttribute("data-opened-by-link");
  const link = links[currentIndex];
  if (link && location.hash === `#${link.id}`) history.replaceState(null, "", location.pathname + location.search);
  if (zoomButton) setMagnified(false);
  link?.focus();
});

addEventListener("resize", () => {
  placeControls();
  resetZoom();
  if (dialog.open) void enlargePrivate(links[currentIndex]);
});
addEventListener("hashchange", openFromHash);
dialog.dataset.ready = "";
openFromHash();

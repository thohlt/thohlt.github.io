import { textIn } from "./data.mjs";
import { find, findAll, findAround } from "./elements.mjs";
import { animateListChange } from "./motion.mjs";
import { type Photo, type SealedFile, type Video, accessFor, photosFrom } from "./photo-index.mjs";
import { KEY_LENGTH, PREFIX, cleanKey, problemOf } from "./photo-key.mjs";
import { createPlayer } from "./private-video.mjs";

// Where a private photo stood on the last visit, for inline/photos-gallery.ts.
interface Place {
  before: string | undefined;
  ratio: number;
  country: string;
  year: string;
  visibility: "Private";
}

const FOLDER = "/photography/private/";
// Tells the page that a key is saved, and where the photos will stand. The key itself is in the database.
const PLACES = "private-photos";

const HINTS = {
  empty: (): string => "",
  prefix: (): string => `A key starts with “${PREFIX}”.`,
  characters: (): string => `After “${PREFIX}”, a key has only letters and digits.`,
  short: (key: string): string => `${key.length} of ${KEY_LENGTH} characters`,
  long: (key: string): string => `${key.length - KEY_LENGTH} too many: a key has ${KEY_LENGTH} characters.`,
  complete: (): string => `${KEY_LENGTH} of ${KEY_LENGTH} characters. Now check if the key works.`,
  checking: (): string => "Checking the key…",
  works: (): string => successText(privateItems().length),
  typo: (): string => "This key does not work, because a character in it is wrong. Copy the whole key again.",
  unknown: (): string => "This key does not work, or not anymore. Ask me for a new one.",
  failed: (): string => "The photos could not be loaded. Check your connection and try again.",
};
type State = keyof typeof HINTS;

const WRONG = new Set<State>(["prefix", "characters", "long", "typo", "unknown", "failed"]);

const successText = (count: number): string => {
  if (count === 0) return "The key works. There are no private photos yet.";
  return `The key works. ${count === 1 ? "One private photo is" : `${count} private photos are`} now among the others.`;
};

const gallery = find(HTMLElement, ".gallery");
const openButton = find(HTMLElement, "#enter-key");
const savedButton = find(HTMLElement, "#saved-key");
const dialog = find(HTMLDialogElement, ".private-photos");
const savedDialog = find(HTMLDialogElement, ".private-photos + .private-photos");
const form = find(HTMLFormElement, "form", dialog);
const input = find(HTMLInputElement, "input", form);
const hint = find(HTMLElement, "[role=status]", form);
const submitButton = find(HTMLButtonElement, "[type=submit]", form);

let isUnlocked = false;
let removals = 0;

// Also the empty places for them.
const privateItems = (): NodeListOf<Element> => gallery.querySelectorAll('[data-visibility="Private"]');

const finished = <Result,>(request: IDBRequest<Result>): Promise<Result> => new Promise<Result>((resolve, reject) => {
  request.onsuccess = (): void => { resolve(request.result); };
  request.onerror = (): void => { reject(request.error ?? new Error("Unknown")); };
});

const openStore = async (mode: IDBTransactionMode): Promise<IDBObjectStore> => {
  const opening = indexedDB.open("private-photos", 1);
  opening.onupgradeneeded = (): IDBObjectStore => opening.result.createObjectStore("keys");
  return (await finished(opening)).transaction("keys", mode).objectStore("keys");
};

// The browser keeps the key in a form that no script can read, not even this one.
const saveKey = async (key: CryptoKey, places: string): Promise<void> => {
  try {
    await finished((await openStore("readwrite")).put(key, "own"));
    localStorage.setItem(PLACES, places);
  } catch {}
};

const savedPlaces = (): string | null => {
  try {
    return localStorage.getItem(PLACES);
  } catch {
    return null;
  }
};

const savedKey = async (): Promise<CryptoKey | undefined> => {
  try {
    const key: unknown = await finished((await openStore("readonly")).get("own"));
    return key instanceof CryptoKey ? key : undefined;
  } catch {
    return undefined;
  }
};

const deleteKey = async (): Promise<void> => {
  try {
    localStorage.removeItem(PLACES);
    await finished((await openStore("readwrite")).delete("own"));
  } catch {}
};

// private-photos/manage.sh writes the files.
const toBytes = (text: string): Uint8Array<ArrayBuffer> => new TextEncoder().encode(text);
const fromHex = (text: string): Uint8Array<ArrayBuffer> => Uint8Array.from(text.match(/../gu) ?? [], (byte) => Number.parseInt(byte, 16));
const fromBase64 = (text: string): Uint8Array<ArrayBuffer> => Uint8Array.from(atob(text), (character) => character.charCodeAt(0));
const toHex = (buffer: ArrayBuffer): string => [...new Uint8Array(buffer)].map((byte) => byte.toString(16).padStart(2, "0")).join("");

const importKey = async (text: string): Promise<CryptoKey> => crypto.subtle.importKey("raw", toBytes(text), "HKDF", false, ["deriveBits"]);
const derive = async (key: CryptoKey, salt: BufferSource, purpose: string): Promise<string> => toHex(await crypto.subtle.deriveBits({ name: "HKDF", hash: "SHA-512", salt, info: toBytes(purpose) }, key, 512));

type Bytes = Uint8Array<ArrayBuffer>;

const SIGNATURE_LENGTH = 64;
// A frame that could not load itself sends no message.
const LONGEST_SILENCE = 10_000;

// The first half of the secret signs the content and its context, the other half encrypts it like `openssl enc`.
const isGenuine = async (secret: string, context: string, box: Bytes, signature: Bytes): Promise<boolean> => {
  const key = await crypto.subtle.importKey("raw", fromHex(secret.slice(0, 64)), { name: "HMAC", hash: "SHA-512" }, false, ["verify"]);
  const signed = await new Blob([`${context}\n`, box]).arrayBuffer();
  return crypto.subtle.verify("HMAC", key, signature, signed);
};

const decrypt = async (secret: string, context: string, sealed: Bytes): Promise<ArrayBuffer> => {
  const box = sealed.subarray(0, -SIGNATURE_LENGTH);
  if (!await isGenuine(secret, context, box, sealed.subarray(-SIGNATURE_LENGTH))) throw new Error("Not genuine");
  const password = await crypto.subtle.importKey("raw", toBytes(secret.slice(64)), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-512", salt: box.subarray(8, 16), iterations: 10_000 }, password, 384);
  const key = await crypto.subtle.importKey("raw", bits.slice(0, 32), "AES-CBC", false, ["decrypt"]);
  return crypto.subtle.decrypt({ name: "AES-CBC", iv: bits.slice(32) }, key, box.subarray(16));
};

const toText = (buffer: ArrayBuffer): string => new TextDecoder().decode(buffer);

const download = async (address: string, options: RequestInit = {}): Promise<Response> => {
  const response = await fetch(address, options);
  if (!response.ok) throw new Error(`Status ${response.status}`);
  return response;
};

// private-photos/manage.sh writes the index. The script in the head of the page has already asked for it.
const downloadIndex = async (): Promise<unknown> => {
  const early = window.privateIndex;
  delete window.privateIndex;
  const response = early ? await early : await download(`${FOLDER}index.json`, { cache: "no-cache" });
  return response.json();
};

type Download = (file: string, signal?: AbortSignal) => Promise<Bytes>;

const downloadBytes: Download = async (file, signal) => {
  const response = await download(FOLDER + file, signal ? { signal } : {});
  return new Uint8Array(await response.arrayBuffer());
};

// The frame sends the original, if it can load it, and then another message. See inline/original-frame.ts.
const downloadOriginal: Download = async (file, signal) => {
  signal?.throwIfAborted();
  const frame = document.createElement("iframe");
  frame.sandbox.add("allow-scripts");
  frame.hidden = true;
  frame.title = "Original photo";
  frame.src = `/original-frame/#${file}`;
  const listening = new AbortController();
  try {
    return await new Promise<Bytes>((resolve, reject) => {
      const fail = (): void => { reject(new Error("No original")); };
      addEventListener("message", ({ source, data }: MessageEvent<unknown>) => {
        if (source !== frame.contentWindow) return;
        if (data instanceof ArrayBuffer) resolve(new Uint8Array(data));
        else fail();
      }, { signal: listening.signal });
      frame.addEventListener("load", () => { setTimeout(fail, LONGEST_SILENCE); });
      signal?.addEventListener("abort", fail);
      document.body.append(frame);
    });
  } finally {
    listening.abort();
    frame.remove();
  }
};

// It is filled up a little beyond its size.
const openFile = async ({ file, key, size }: SealedFile, sealed: Bytes): Promise<ArrayBuffer> => (await decrypt(key, file, sealed)).slice(0, size);

const openImage = async (image: SealedFile, sealed: Bytes): Promise<string> => URL.createObjectURL(new Blob([await openFile(image, sealed)], { type: image.type }));

// One part after another, and each goes into a Blob at once: browsers can move those out of the memory.
const loadOriginalVideo = async ({ parts }: Video, signal?: AbortSignal, showProgress?: ShowProgress): Promise<string> => {
  const contents: Blob[] = [];
  for (const part of parts) {
    contents.push(new Blob([await openFile(part, await downloadOriginal(part.file, signal))]));
    showProgress?.(contents.length / parts.length);
  }
  return URL.createObjectURL(new Blob(contents));
};

// The list of private photos, or nothing if this key has no access.
const loadPhotos = async (key: CryptoKey): Promise<Photo[] | undefined> => {
  const index = await downloadIndex();
  const salt = fromBase64(textIn(index, "salt"));
  const id = (await derive(key, salt, "id")).slice(0, 32);
  const access = accessFor(index, id);
  if (access === undefined) return undefined;
  const secret = toText(await decrypt(await derive(key, salt, "encryption"), id, fromBase64(access)));
  // Normalized, because folder names from a Mac have accents as separate characters.
  const photos: unknown = JSON.parse(toText(await decrypt(secret, "photos", fromBase64(textIn(index, "photos")))).normalize());
  return photosFrom(photos);
};

// Returns the address of the photo in the browser's memory. A failed photo is tried again the next time.
const photoLoader = (sizes: Partial<Record<PhotoSize, SealedFile>>, downloadLargest: Download): DecryptPhoto => {
  const addresses = new Map<PhotoSize, Promise<string>>();
  return (size, signal) => {
    const known = addresses.get(size);
    if (known) return known;
    const file = sizes[size];
    if (!file) return Promise.reject(new Error(`No file for ${size}`));
    const downloadSize = size === "original" ? downloadLargest : downloadBytes;
    const address = downloadSize(file.file, signal).then((sealed) => openImage(file, sealed));
    address.catch(() => addresses.delete(size));
    addresses.set(size, address);
    return address;
  };
};

const thumbnailLoader = new IntersectionObserver((entries) => {
  for (const { isIntersecting, target } of entries) {
    if (!isIntersecting || !(target instanceof HTMLAnchorElement)) continue;
    // One that failed is still watched, so it is tried again when it comes back into view.
    target.decryptPhoto?.("thumbnail").then((address) => {
      find(HTMLImageElement, "img", target).src = address;
      thumbnailLoader.unobserve(target);
    }, () => undefined);
  }
}, { rootMargin: "100% 0px" });

const emptyImage = (width: number, height: number): string => `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"/>`)}`;

const countryOf = (caption: string): string => caption.split(", ").pop() ?? "";

const addVideo = (link: HTMLAnchorElement, video: Video): void => {
  const { type, pieces, file } = video;
  const { decryptPhoto } = link;
  Object.assign(link.dataset, { video: "", file, original: link.href });
  link.decryptPhoto = (size, signal, showProgress): Promise<string> => (
    size === "original" || !decryptPhoto ? loadOriginalVideo(video, signal, showProgress) : decryptPhoto(size, signal)
  );
  link.createPlayer = (stop): HTMLVideoElement => createPlayer({
    type,
    durations: pieces.map(({ duration }) => duration),
    loadPiece: async (index, signal) => {
      const piece = pieces[index];
      if (!piece) throw new RangeError(`There is no piece ${index}`);
      return openFile(piece, await downloadOriginal(piece.file, signal));
    },
  }, stop);
};

const createItem = ({ name, year, caption, width, height, thumbnail, large, medium, original, video }: Photo): HTMLLIElement => {
  const label = `${caption}, ${year} (private${video ? " video" : ""})`;
  const image = Object.assign(new Image(width, height), { alt: label, src: emptyImage(width, height) });
  const link = document.createElement("a");
  link.id = `private-${encodeURIComponent(name)}`;
  link.href = `#${link.id}`;
  Object.assign(link.dataset, { width, height, caption: label });
  // The viewer calls it too.
  link.decryptPhoto = photoLoader({ thumbnail, medium: medium ?? large, large, ...original && { original } }, medium ? downloadOriginal : downloadBytes);
  if (original) link.dataset.original = link.href;
  if (video) addVideo(link, video);
  link.append(image);
  thumbnailLoader.observe(link);

  const item = document.createElement("li");
  Object.assign(item.dataset, { country: countryOf(caption), year, visibility: "Private" });
  item.style.setProperty("--ratio", `${width} / ${height}`);
  item.append(link);
  return item;
};

// Before the public photos of the same place and year, or else before those of that year and older ones.
const itemAfter = ({ caption, year }: Photo, publicItems: HTMLElement[]): HTMLElement | null => (
  publicItems.find((item) => item.querySelector("a")?.dataset.caption === `${caption}, ${year}`)
  ?? publicItems.find((item) => item.dataset.year !== undefined && item.dataset.year <= year)
  ?? null
);

const placeOf = ({ caption, year, width, height }: Photo, next: HTMLElement | null): Place => ({
  before: next?.querySelector("a")?.id,
  ratio: width / height,
  country: countryOf(caption),
  year,
  visibility: "Private",
});

const changeGallery = (change: () => void): void => {
  for (const item of privateItems()) item.remove();
  change();
  openButton.hidden = isUnlocked;
  // Also when the photos could not be loaded, so the key can still be removed.
  savedButton.hidden = !isUnlocked && savedPlaces() === null;
  gallery.dispatchEvent(new Event("photoschange"));
};

// Returns the places of the photos, for the next visit.
const addPhotos = (photos: Photo[]): string => {
  const publicItems = findAll(HTMLElement, '[data-visibility="Public"]', gallery);
  const entries = photos.map((photo) => ({ photo, next: itemAfter(photo, publicItems) }));
  const places = JSON.stringify(entries.map(({ photo, next }) => placeOf(photo, next)));
  const insert = (): void => {
    changeGallery(() => {
      for (const { photo, next } of entries) gallery.insertBefore(createItem(photo), next);
    });
  };
  isUnlocked = true;
  // In the places kept for them they are just there. Otherwise they move in.
  if (places === savedPlaces()) insert();
  else animateListChange(gallery, insert);
  const isLinked = photos.some(({ name }) => location.hash === `#private-${encodeURIComponent(name)}`);
  if (isLinked) dispatchEvent(new HashChangeEvent("hashchange"));
  return places;
};

const showPrivatePhotos = async (key: CryptoKey): Promise<State | undefined> => {
  const removalsBefore = removals;
  const photos = await loadPhotos(key);
  if (removals > removalsBefore) return "empty";
  if (!photos) return "unknown";
  // Another key was entered while this one was still being checked.
  if (!isUnlocked) await saveKey(key, addPhotos(photos));
  return undefined;
};

// Returns what went wrong, if anything did.
const unlock = async (key: CryptoKey | Promise<CryptoKey | undefined>): Promise<State | undefined> => {
  try {
    const readyKey = await key;
    return readyKey ? await showPrivatePhotos(readyKey) : "failed";
  } catch {
    return "failed";
  }
};

const unlockWithText = async (text: string): Promise<State | undefined> => {
  const key = cleanKey(text);
  return problemOf(key) ?? unlock(importKey(key));
};

const showState = (state: State, key = ""): void => {
  hint.textContent = HINTS[state](key);
  hint.dataset.state = state;
  input.setAttribute("aria-invalid", String(WRONG.has(state)));
  submitButton.disabled = !["complete", "failed", "checking", "works"].includes(state);
};

const checkInput = (): void => {
  const key = cleanKey(input.value);
  const problem = key === "" ? "empty" : problemOf(key);
  // A typo is only reported after submitting. Before, it would look like the answer to whether the key works.
  showState(problem === undefined || problem === "typo" ? "complete" : problem, key);
};

const resetForm = (): void => {
  input.value = "";
  submitButton.textContent = "Check the key";
  delete form.dataset.done;
  checkInput();
};

const showSuccess = (): void => {
  input.value = "";
  // Before the field is hidden, which would drop the focus.
  submitButton.focus();
  submitButton.textContent = "See the photos";
  form.dataset.done = "";
  showState("works");
  if (!dialog.open) savedButton.focus();
};

const unlockFromForm = async (event: SubmitEvent): Promise<void> => {
  event.preventDefault();
  if (form.hasAttribute("aria-busy")) return;
  if ("done" in form.dataset) {
    dialog.close();
    return;
  }
  const text = input.value;
  form.setAttribute("aria-busy", "true");
  showState("checking");
  // The field is empty when the photos for the saved key could not be loaded.
  const problem = await (text === "" ? unlock(savedKey()) : unlockWithText(text));
  form.removeAttribute("aria-busy");
  if (problem === undefined) {
    showSuccess();
  } else if (input.value === text) {
    input.focus();
    showState(problem);
  }
};

const hidePrivatePhotos = (): void => {
  isUnlocked = false;
  animateListChange(gallery, () => { changeGallery(() => undefined); });
};

const removeKey = async (): Promise<void> => {
  removals += 1;
  await deleteKey();
  resetForm();
  hidePrivatePhotos();
  openButton.focus();
};

const unlockWithSavedKey = async (): Promise<void> => {
  if (savedPlaces() === null) return;
  const key = await savedKey();
  const problem = key ? await unlock(key) : "empty";
  // Its old answer must not decide about a key that is entered later.
  delete window.privateIndex;
  // Another key was entered and saved while this one was still being checked.
  if (problem === undefined || isUnlocked) return;
  if (problem !== "failed") await deleteKey();
  hidePrivatePhotos();
  if (input.value === "") showState(problem);
};

const setUpDialog = (element: HTMLDialogElement, button: HTMLElement): void => {
  button.addEventListener("click", () => {
    element.returnValue = "";
    element.showModal();
  });
  element.addEventListener("click", (event) => {
    if (event.target === element || findAround(HTMLElement, event, ".private-close")) element.close();
  });
};

setUpDialog(dialog, openButton);
setUpDialog(savedDialog, savedButton);
dialog.addEventListener("close", () => {
  // It takes the place of the padlock, which had the focus before.
  if (isUnlocked) savedButton.focus();
});
savedDialog.addEventListener("close", () => {
  if (savedDialog.returnValue === "remove") void removeKey();
});
form.addEventListener("submit", (event) => { void unlockFromForm(event); });
input.addEventListener("input", checkInput);
// Safari 18.2 keeps the dialog open while the focus is in the text field.
input.addEventListener("keydown", (event) => {
  if (event.key === "Escape") dialog.close();
});
dialog.dataset.ready = "";
void unlockWithSavedKey();

import { animateListChange } from "./motion.mjs";
import { KEY_LENGTH, PREFIX, cleanKey, problemOf } from "./photo-key.mjs";

export interface SealedFile {
  file: string;
  key: string;
  size: number;
  type: string;
}

export interface Photo extends Record<PhotoSize, SealedFile> {
  name: string;
  year: string;
  caption: string;
  width: number;
  height: number;
}

export interface PrivateIndex {
  salt: string;
  access: Record<string, string>;
  photos: string;
}

// Where a private photo stood on the last visit, for inline/photography-gallery.ts.
export interface Place {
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
  empty: () => "",
  prefix: () => `A key starts with “${PREFIX}”.`,
  characters: () => `After “${PREFIX}”, a key has only letters and digits.`,
  short: (key: string) => `${key.length} of ${KEY_LENGTH} characters`,
  long: (key: string) => `${key.length - KEY_LENGTH} too many: a key has ${KEY_LENGTH} characters.`,
  complete: () => `${KEY_LENGTH} of ${KEY_LENGTH} characters. Now check if the key works.`,
  checking: () => "Checking the key…",
  works: () => successText(privateItems().length),
  typo: () => "This key does not work, because a character in it is wrong. Copy the whole key again.",
  unknown: () => "This key does not work, or not anymore. Ask me for a new one.",
  failed: () => "The photos could not be loaded. Check your connection and try again.",
};
type State = keyof typeof HINTS;

const WRONG: State[] = ["prefix", "characters", "long", "typo", "unknown", "failed"];

const successText = (count: number) => {
  if (count === 0) return "The key works. There are no private photos yet.";
  return `The key works. ${count === 1 ? "One private photo is" : `${count} private photos are`} now among the others.`;
};

const root = document.documentElement;
const gallery = document.querySelector<HTMLElement>(".gallery")!;
const openButton = document.getElementById("enter-key")!;
const savedButton = document.getElementById("saved-key")!;
const [dialog, savedDialog] = document.querySelectorAll(".private-photos") as unknown as [HTMLDialogElement, HTMLDialogElement];
const form = dialog.querySelector("form")!;
const input = form.querySelector("input")!;
const hint = form.querySelector<HTMLElement>("[role=status]")!;
const submitButton = form.querySelector<HTMLButtonElement>("[type=submit]")!;

let isUnlocked = false;
let removals = 0;

// Also the empty places for them.
const privateItems = () => gallery.querySelectorAll('[data-visibility="Private"]');

const finished = <Result,>(request: IDBRequest<Result>) => new Promise<Result>((resolve, reject) => {
  request.onsuccess = () => resolve(request.result);
  request.onerror = () => reject(request.error!);
});

const openStore = async (mode: IDBTransactionMode) => {
  const opening = indexedDB.open("private-photos", 1);
  opening.onupgradeneeded = () => opening.result.createObjectStore("keys");
  return (await finished(opening)).transaction("keys", mode).objectStore("keys");
};

// The browser keeps the key in a form that no script can read, not even this one.
const saveKey = async (key: CryptoKey, places: string) => {
  try {
    await finished((await openStore("readwrite")).put(key, "own"));
    localStorage.setItem(PLACES, places);
  } catch {}
};

const savedPlaces = () => {
  try {
    return localStorage.getItem(PLACES);
  } catch {
    return null;
  }
};

const savedKey = async () => {
  try {
    return await finished((await openStore("readonly")).get("own")) as CryptoKey | undefined;
  } catch {
    return undefined;
  }
};

const deleteKey = async () => {
  try {
    localStorage.removeItem(PLACES);
    await finished((await openStore("readwrite")).delete("own"));
  } catch {}
};

// private-photos/manage.sh writes the files.
const toBytes = (text: string) => new TextEncoder().encode(text);
const fromHex = (text: string) => Uint8Array.from(text.match(/../g)!, (byte) => parseInt(byte, 16));
const fromBase64 = (text: string) => Uint8Array.from(atob(text), (character) => character.charCodeAt(0));
const toHex = (buffer: ArrayBuffer) => [...new Uint8Array(buffer)].map((byte) => byte.toString(16).padStart(2, "0")).join("");

const importKey = async (text: string) => crypto.subtle.importKey("raw", toBytes(text), "HKDF", false, ["deriveBits"]);
const derive = async (key: CryptoKey, salt: BufferSource, purpose: string) => toHex(await crypto.subtle.deriveBits({ name: "HKDF", hash: "SHA-512", salt, info: toBytes(purpose) }, key, 512));

type Bytes = Uint8Array<ArrayBuffer>;

const SIGNATURE_LENGTH = 64;

// The first half of the secret signs the content and its context, the other half encrypts it like `openssl enc`.
const isGenuine = async (secret: string, context: string, box: Bytes, signature: Bytes) => {
  const key = await crypto.subtle.importKey("raw", fromHex(secret.slice(0, 64)), { name: "HMAC", hash: "SHA-512" }, false, ["verify"]);
  const signed = await new Blob([`${context}\n`, box]).arrayBuffer();
  return crypto.subtle.verify("HMAC", key, signature, signed);
};

const decrypt = async (secret: string, context: string, sealed: Bytes) => {
  const box = sealed.subarray(0, -SIGNATURE_LENGTH);
  if (!await isGenuine(secret, context, box, sealed.subarray(-SIGNATURE_LENGTH))) throw new Error("Not genuine");
  const password = await crypto.subtle.importKey("raw", toBytes(secret.slice(64)), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-512", salt: box.subarray(8, 16), iterations: 10000 }, password, 384);
  const key = await crypto.subtle.importKey("raw", bits.slice(0, 32), "AES-CBC", false, ["decrypt"]);
  return crypto.subtle.decrypt({ name: "AES-CBC", iv: bits.slice(32) }, key, box.subarray(16));
};

const toText = (buffer: ArrayBuffer) => new TextDecoder().decode(buffer);

const download = async (name: string, options?: RequestInit) => {
  const response = await fetch(FOLDER + name, options);
  if (!response.ok) throw new Error(`Status ${response.status}`);
  return response;
};

// The script in the head of the page has already asked for it.
const downloadIndex = async () => {
  const early = window.privateIndex;
  delete window.privateIndex;
  const response = early ? await early : await download("index.json", { cache: "no-cache" });
  return response.json() as Promise<PrivateIndex>;
};

const readBody = async (body: ReadableStream<Bytes>, onProgress: (length: number) => void) => {
  const reader = body.getReader();
  const parts: Bytes[] = [];
  let length = 0;
  for (let part = await reader.read(); !part.done; part = await reader.read()) {
    parts.push(part.value);
    length += part.value.length;
    onProgress(length);
  }
  return new Uint8Array(await new Blob(parts).arrayBuffer());
};

const loadImage = async ({ file, key, size, type }: SealedFile, { signal, onProgress = () => {} }: DownloadOptions = {}) => {
  const { body } = await download(file, { signal } as RequestInit);
  // It is filled up a little beyond its size.
  const sealed = await readBody(body!, (length) => onProgress(Math.min(length / size, 1)));
  const image = (await decrypt(key, file, sealed)).slice(0, size);
  return URL.createObjectURL(new Blob([image], { type }));
};

// The list of private photos, or nothing if this key has no access.
const loadPhotos = async (key: CryptoKey) => {
  const index = await downloadIndex();
  const salt = fromBase64(index.salt);
  const id = (await derive(key, salt, "id")).slice(0, 32);
  if (!Object.keys(index.access).includes(id)) return undefined;
  const secret = toText(await decrypt(await derive(key, salt, "encryption"), id, fromBase64(index.access[id]!)));
  // Normalized, because folder names from a Mac have accents as separate characters.
  return JSON.parse(toText(await decrypt(secret, "photos", fromBase64(index.photos))).normalize()) as Photo[];
};

// Returns the address of the photo in the browser's memory. A failed photo is tried again the next time.
const photoLoader = (sizes: Record<PhotoSize, SealedFile>) => {
  const addresses = new Map<PhotoSize, Promise<string>>();
  return (size: PhotoSize, options?: DownloadOptions) => {
    if (!addresses.has(size)) {
      const address = loadImage(sizes[size], options);
      address.catch(() => addresses.delete(size));
      addresses.set(size, address);
    }
    return addresses.get(size)!;
  };
};

const thumbnailLoader = new IntersectionObserver((entries) => {
  for (const { isIntersecting, target } of entries as (IntersectionObserverEntry & { target: HTMLAnchorElement })[]) {
    if (!isIntersecting) continue;
    // One that failed is still watched, so it is tried again when it comes back into view.
    target.decryptPhoto!("thumbnail").then((address) => {
      target.querySelector("img")!.src = address;
      thumbnailLoader.unobserve(target);
    }, () => {});
  }
}, { rootMargin: "100% 0px" });

const emptyImage = (width: number, height: number) => `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"/>`)}`;

const countryOf = (caption: string) => caption.split(", ").pop()!;

const createItem = ({ name, year, caption, width, height, thumbnail, large, original }: Photo) => {
  const label = `${caption}, ${year} (private)`;
  const image = Object.assign(new Image(width, height), { alt: label, src: emptyImage(width, height) });
  const link = document.createElement("a");
  link.id = `private-${encodeURIComponent(name)}`;
  link.href = `#${link.id}`;
  Object.assign(link.dataset, { width, height, caption: label });
  // The viewer calls it too.
  link.decryptPhoto = photoLoader({ thumbnail, large, original });
  if (original) link.dataset.original = link.href;
  link.append(image);
  thumbnailLoader.observe(link);

  const item = document.createElement("li");
  Object.assign(item.dataset, { country: countryOf(caption), year, visibility: "Private" });
  item.append(link);
  return item;
};

// Before the public photos of the same place and year, or else before those of that year and older ones.
const itemAfter = ({ caption, year }: Photo, publicItems: HTMLElement[]) => (
  publicItems.find((item) => item.querySelector("a")!.dataset.caption === `${caption}, ${year}`)
  ?? publicItems.find((item) => item.dataset.year! <= year)
  ?? null
);

const placeOf = ({ caption, year, width, height }: Photo, next: HTMLElement | null): Place => ({
  before: next?.querySelector("a")!.id,
  ratio: width / height,
  country: countryOf(caption),
  year,
  visibility: "Private",
});

const changeGallery = (change: () => void) => {
  for (const item of privateItems()) item.remove();
  change();
  openButton.hidden = isUnlocked;
  // Also when the photos could not be loaded, so the key can still be removed.
  savedButton.hidden = !isUnlocked && savedPlaces() === null;
  gallery.dispatchEvent(new Event("photoschange"));
};

// Returns the places of the photos, for the next visit.
const addPhotos = (photos: Photo[]) => {
  const publicItems = [...gallery.querySelectorAll<HTMLElement>('[data-visibility="Public"]')];
  const entries = photos.map((photo) => ({ photo, next: itemAfter(photo, publicItems) }));
  const places = JSON.stringify(entries.map(({ photo, next }) => placeOf(photo, next)));
  const insert = () => changeGallery(() => {
    for (const { photo, next } of entries) gallery.insertBefore(createItem(photo), next);
  });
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
    return await showPrivatePhotos((await key)!);
  } catch {
    return "failed";
  }
};

const unlockWithText = async (text: string) => {
  const key = cleanKey(text);
  return problemOf(key) ?? unlock(importKey(key));
};

const showState = (state: State, key?: string) => {
  hint.textContent = HINTS[state](key!);
  hint.dataset.state = state;
  input.setAttribute("aria-invalid", String(WRONG.includes(state)));
  submitButton.disabled = !["complete", "failed", "checking", "works"].includes(state);
};

const checkInput = () => {
  const key = cleanKey(input.value);
  const problem = key ? problemOf(key) : "empty";
  // A typo is only reported after submitting. Before, it would look like the answer to whether the key works.
  showState(!problem || problem === "typo" ? "complete" : problem, key);
};

const resetForm = () => {
  input.value = "";
  submitButton.textContent = "Check the key";
  delete form.dataset.done;
  checkInput();
};

const showSuccess = () => {
  input.value = "";
  // Before the field is hidden, which would drop the focus.
  submitButton.focus();
  submitButton.textContent = "See the photos";
  form.dataset.done = "";
  showState("works");
  if (!dialog.open) savedButton.focus();
};

const unlockFromForm = async (event: SubmitEvent) => {
  event.preventDefault();
  // Safari 15.4 submits with Enter although the button is disabled.
  if (submitButton.disabled || form.hasAttribute("aria-busy")) return;
  if ("done" in form.dataset) {
    dialog.close();
    return;
  }
  const text = input.value;
  form.setAttribute("aria-busy", "true");
  showState("checking");
  // The field is empty when the photos for the saved key could not be loaded.
  const problem = await (text ? unlockWithText(text) : unlock(savedKey()));
  form.removeAttribute("aria-busy");
  if (!problem) {
    showSuccess();
  } else if (input.value === text) {
    input.focus();
    showState(problem);
  }
};

const hidePrivatePhotos = () => {
  isUnlocked = false;
  animateListChange(gallery, () => changeGallery(() => {}));
};

const removeKey = async () => {
  removals += 1;
  await deleteKey();
  resetForm();
  hidePrivatePhotos();
  openButton.focus();
};

const unlockWithSavedKey = async () => {
  if (!savedPlaces()) return;
  const key = await savedKey();
  const problem = key ? await unlock(key) : "empty";
  // Its old answer must not decide about a key that is entered later.
  delete window.privateIndex;
  // Another key was entered and saved while this one was still being checked.
  if (!problem || isUnlocked) return;
  if (problem !== "failed") await deleteKey();
  hidePrivatePhotos();
  if (!input.value) showState(problem);
};

const setUpDialog = (element: HTMLDialogElement, button: HTMLElement) => {
  button.addEventListener("click", () => {
    root.dataset.privateDialog = "";
    element.returnValue = "";
    element.showModal();
  });
  element.addEventListener("close", () => delete root.dataset.privateDialog);
  element.addEventListener("click", ({ target }) => {
    if (target === element || (target as Element).closest(".private-close")) element.close();
  });
  // Safari 15 scrolls the page behind a dialog although its overflow is hidden.
  element.addEventListener("touchmove", (event) => {
    const needsScrolling = element.scrollHeight > element.clientHeight;
    if (event.touches.length === 1 && !needsScrolling) event.preventDefault();
  }, { passive: false });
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
form.addEventListener("submit", unlockFromForm);
input.addEventListener("input", checkInput);
// Safari 15.4 keeps the dialog open while the focus is in the text field.
input.addEventListener("keydown", (event) => {
  if (event.key === "Escape") dialog.close();
});
dialog.dataset.ready = "";
void unlockWithSavedKey();

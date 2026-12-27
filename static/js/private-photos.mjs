import { animateListChange } from "./motion.mjs";
import { KEY_LENGTH, PREFIX, findKey, problemOf } from "./photo-key.mjs";

const FOLDER = "/photography/private/";
// Tells the page that a key is saved, and where the photos will stand. The key itself is in the database.
const PLACES = "private-photos";

const HINTS = {
  empty: () => "",
  prefix: () => `A key starts with “${PREFIX}”.`,
  characters: () => `After “${PREFIX}”, a key has only letters and digits.`,
  short: (key) => `${key.length} of ${KEY_LENGTH} characters`,
  long: (key) => `${key.length - KEY_LENGTH} too many: a key has ${KEY_LENGTH} characters.`,
  typo: () => "A character is wrong or missing. Copy the whole key again.",
  complete: () => "Complete. Now check if it works.",
  checking: () => "Checking the key…",
  works: () => successText(countPrivate()),
  unknown: () => "This key does not work, or not anymore. Ask me for a new one.",
  failed: () => "The photos could not be loaded. Check your connection and try again.",
};
const WRONG = ["prefix", "characters", "long", "typo", "unknown", "failed"];

const successText = (count) => {
  if (count === 0) return "The key works. There are no private photos yet.";
  return `The key works. ${count === 1 ? "One private photo is" : `${count} private photos are`} now among the others.`;
};

const root = document.documentElement;
const gallery = document.querySelector(".gallery");
const openButton = document.querySelector(".private-button");
const dialog = document.querySelector(".private-photos");
const form = dialog.querySelector("form");
const input = form.querySelector("textarea");
const hint = form.querySelector("[role=status]");
const submitButton = form.querySelector("[type=submit]");

let isUnlocked = false;

const countPrivate = () => gallery.querySelectorAll('[data-visibility="Private"]').length;

const finished = (request) => new Promise((resolve, reject) => {
  request.onsuccess = () => resolve(request.result);
  request.onerror = () => reject(request.error);
});

const openStore = async (mode) => {
  const opening = indexedDB.open("private-photos", 1);
  opening.onupgradeneeded = () => opening.result.createObjectStore("keys");
  return (await finished(opening)).transaction("keys", mode).objectStore("keys");
};

// The browser keeps the key in a form that no script can read, not even this one.
const saveKey = async (key, places) => {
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
    return await finished((await openStore("readonly")).get("own"));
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

// The format of the files is in private-photos/seal.mjs.
const toBytes = (text) => new TextEncoder().encode(text);
const fromBase64 = (text) => Uint8Array.from(atob(text), (character) => character.charCodeAt(0));
const toHex = (buffer) => [...new Uint8Array(buffer)].map((byte) => byte.toString(16).padStart(2, "0")).join("");

const importKey = async (text) => crypto.subtle.importKey("raw", toBytes(text), "HKDF", false, ["deriveBits", "deriveKey"]);
const derivation = (salt, purpose) => ({ name: "HKDF", hash: "SHA-512", salt, info: toBytes(purpose) });

const split = (sealed, context) => ({
  algorithm: { name: "AES-GCM", iv: sealed.subarray(0, 12), additionalData: toBytes(context) },
  content: sealed.subarray(12),
});

const decrypt = (key, context, sealed) => {
  const { algorithm, content } = split(sealed, context);
  return crypto.subtle.decrypt(algorithm, key, content);
};

const download = async (name, options) => {
  const response = await fetch(FOLDER + name, options);
  if (!response.ok) throw new Error(`Status ${response.status}`);
  return response;
};

// The script in the head of the page has already asked for it.
const downloadIndex = async () => {
  const early = window.privateIndex;
  delete window.privateIndex;
  const response = early ? await early : await download("index.json", { cache: "no-cache" });
  return response.json();
};

const readBody = async (body, onProgress) => {
  const reader = body.getReader();
  const parts = [];
  let length = 0;
  for (let part = await reader.read(); !part.done; part = await reader.read()) {
    parts.push(part.value);
    length += part.value.length;
    onProgress(length);
  }
  return new Uint8Array(await new Blob(parts).arrayBuffer());
};

const loadImage = async ({ file, key, size, type = "image/webp" }, { signal, onProgress = () => {} } = {}) => {
  const { body } = await download(file, { signal });
  // It is filled up a little beyond its size.
  const sealed = await readBody(body, (length) => onProgress(Math.min(length / size, 1)));
  const imageKey = await crypto.subtle.importKey("raw", fromBase64(key), "AES-GCM", false, ["decrypt"]);
  const image = (await decrypt(imageKey, file, sealed)).slice(0, size);
  return URL.createObjectURL(new Blob([image], { type }));
};

// The list of private photos, or nothing if this key has no access.
const loadPhotos = async (key) => {
  const index = await downloadIndex();
  const salt = fromBase64(index.salt);
  const id = toHex(await crypto.subtle.deriveBits(derivation(salt, "id"), key, 128));
  if (!Object.keys(index.access).includes(id)) return undefined;
  const ownKey = await crypto.subtle.deriveKey(derivation(salt, "encryption"), key, { name: "AES-GCM", length: 256 }, false, ["unwrapKey"]);
  const { algorithm, content } = split(fromBase64(index.access[id]), id);
  const listKey = await crypto.subtle.unwrapKey("raw", content, ownKey, algorithm, "AES-GCM", false, ["decrypt"]);
  return JSON.parse(new TextDecoder().decode(await decrypt(listKey, "photos", fromBase64(index.photos))));
};

// Returns the address of the photo in the browser's memory. A failed photo is tried again the next time.
const photoLoader = (sizes) => {
  const addresses = new Map();
  return (size, options) => {
    if (!addresses.has(size)) {
      const address = loadImage(sizes[size], options);
      address.catch(() => addresses.delete(size));
      addresses.set(size, address);
    }
    return addresses.get(size);
  };
};

const thumbnailLoader = new IntersectionObserver((entries) => {
  for (const { isIntersecting, target } of entries) {
    if (!isIntersecting) continue;
    // One that failed is still watched, so it is tried again when it comes back into view.
    target.decryptPhoto("thumbnail").then((address) => {
      target.querySelector("img").src = address;
      thumbnailLoader.unobserve(target);
    }, () => {});
  }
}, { rootMargin: "100% 0px" });

const emptyImage = (width, height) => `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"/>`)}`;

const countryOf = (caption) => caption.split(", ").pop();

const createItem = ({ name, year, caption, width, height, thumbnail, large, original }) => {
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
const itemAfter = ({ caption, year }, publicItems) => (
  publicItems.find((item) => item.querySelector("a").dataset.caption === `${caption}, ${year}`)
  ?? publicItems.find((item) => item.dataset.year <= year)
  ?? null
);

const placeOf = ({ caption, year, width, height }, next) => ({
  before: next?.querySelector("a").id,
  ratio: width / height,
  country: countryOf(caption),
  year,
  visibility: "Private",
});

const changeGallery = (change) => {
  for (const place of gallery.querySelectorAll(".gallery-place")) place.remove();
  change();
  // The filter for public and private photos takes the place of the padlock.
  openButton.hidden = countPrivate() > 0;
  gallery.dispatchEvent(new Event("photoschange"));
};

// Returns the places of the photos, for the next visit.
const addPhotos = (photos) => {
  const publicItems = [...gallery.querySelectorAll('[data-visibility="Public"]')];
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

const showPrivatePhotos = async (key) => {
  const photos = await loadPhotos(key);
  if (!photos) return "unknown";
  // Another key was entered while this one was still being checked.
  if (!isUnlocked) await saveKey(key, addPhotos(photos));
  return undefined;
};

// Returns what went wrong, if anything did.
const unlock = async (key) => {
  try {
    return await showPrivatePhotos(await key);
  } catch {
    return "failed";
  }
};

const showState = (state, key) => {
  hint.textContent = HINTS[state](key);
  hint.dataset.state = state;
  input.setAttribute("aria-invalid", String(WRONG.includes(state)));
  submitButton.disabled = !["complete", "failed", "checking", "works"].includes(state);
};

const checkInput = () => {
  const key = findKey(input.value);
  showState(key ? problemOf(key) ?? "complete" : "empty", key);
};

const openDialog = () => {
  root.dataset.askingForKey = "";
  dialog.showModal();
};

// The padlock, which had the focus before the dialog, is gone.
const focusFilter = () => {
  if (openButton.hidden) document.querySelector('[data-filter="visibility"] .filter-button').focus();
};

const showSuccess = () => {
  input.value = "";
  // Before the field is hidden, which would drop the focus.
  submitButton.focus();
  submitButton.textContent = "See the photos";
  form.dataset.done = "";
  showState("works");
  if (!dialog.open) focusFilter();
};

const unlockFromForm = async (event) => {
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
  const problem = await unlock(text ? importKey(findKey(text)) : savedKey());
  form.removeAttribute("aria-busy");
  if (!problem) {
    showSuccess();
  } else if (input.value === text) {
    input.focus();
    showState(problem);
  }
};

const onClose = () => {
  delete root.dataset.askingForKey;
  focusFilter();
};

const answerKeys = (event) => {
  // Safari 15.4 keeps the dialog open while the focus is in the text field.
  if (event.key === "Escape") dialog.close();
  if (event.key !== "Enter") return;
  event.preventDefault();
  submitButton.click();
};

const unlockWithSavedKey = async () => {
  if (!savedPlaces()) return;
  const key = await savedKey();
  const problem = key ? await unlock(key) : "empty";
  // Another key was entered and saved while this one was still being checked.
  if (!problem || isUnlocked) return;
  animateListChange(gallery, () => changeGallery(() => {}));
  if (problem !== "failed") await deleteKey();
  if (!input.value) showState(problem);
};

const unlockWithLink = async (text) => {
  const problem = problemOf(text) ? "incomplete" : await unlock(importKey(text));
  // It may be an old link of someone who has a newer key.
  if (problem) await unlockWithSavedKey();
  // Someone who is already entering another key is not interrupted.
  if (isUnlocked || input.value) return;
  input.value = text;
  if (problem === "incomplete") checkInput();
  else showState(problem);
  if (!dialog.open) openDialog();
};

const unlockOnArrival = async () => {
  const linkedKey = location.hash.startsWith("#key=") ? findKey(location.hash) : undefined;
  // Out of the address, so nobody shares the key along with it.
  if (linkedKey !== undefined) history.replaceState(null, "", location.pathname + location.search);
  await (linkedKey ? unlockWithLink(linkedKey) : unlockWithSavedKey());
  // An old answer must not decide about a key that is entered later.
  delete window.privateIndex;
};

openButton.addEventListener("click", openDialog);
form.addEventListener("submit", unlockFromForm);
input.addEventListener("input", checkInput);
input.addEventListener("keydown", answerKeys);
dialog.addEventListener("click", ({ target }) => {
  if (target === dialog || target.closest(".private-close")) dialog.close();
});
// Safari 15 scrolls the page behind a dialog although its overflow is hidden.
dialog.addEventListener("touchmove", (event) => {
  const needsScrolling = event.target === input || dialog.scrollHeight > dialog.clientHeight;
  if (event.touches.length === 1 && !needsScrolling) event.preventDefault();
}, { passive: false });
dialog.addEventListener("close", onClose);
// A personal link opened while the page is already there.
addEventListener("hashchange", () => {
  if (location.hash.startsWith("#key=")) location.reload();
});
dialog.dataset.ready = "";
unlockOnArrival();

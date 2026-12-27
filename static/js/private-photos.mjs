import { animateListChange } from "./motion.mjs";
import { KEY_LENGTH, PREFIX, findKey, problemOf } from "./photo-key.mjs";

const FOLDER = "/photography/private/";
const LONGEST_WAIT = 2000;
// Tells the script in the head of the page that a key is saved. The key itself is in the database.
const MARK = "private-photos";

const HINTS = {
  empty: () => "",
  prefix: () => `A key starts with “${PREFIX}”.`,
  characters: () => `After “${PREFIX}”, a key has only letters and digits.`,
  short: (key) => `${key.length} of ${KEY_LENGTH} characters`,
  long: (key) => `${key.length - KEY_LENGTH} too many: a key has ${KEY_LENGTH} characters.`,
  typo: () => "A character is wrong or missing. Copy the whole key again.",
  complete: () => "The key is complete.",
  unknown: () => "This key does not work, or not anymore. Ask me for a new one.",
  failed: () => "The photos could not be loaded. Check your connection and try again.",
};
const UNFINISHED = ["empty", "short", "complete"];

const root = document.documentElement;
const gallery = document.querySelector(".gallery");
const openButton = document.querySelector(".private-button");
const dialog = document.querySelector(".private-photos");
const form = dialog.querySelector("form");
const input = form.querySelector("textarea");
const hint = form.querySelector("[role=status]");
const submitButton = form.querySelector("[type=submit]");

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
const saveKey = async (key) => {
  try {
    await finished((await openStore("readwrite")).put(key, "own"));
    localStorage.setItem(MARK, "saved");
  } catch {}
};

const savedKey = async () => {
  try {
    if (localStorage.getItem(MARK)) return await finished((await openStore("readonly")).get("own"));
  } catch {}
  return undefined;
};

const deleteKey = async () => {
  try {
    localStorage.removeItem(MARK);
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

const loadImage = async ({ file, key, size }) => {
  const sealed = new Uint8Array(await (await download(file)).arrayBuffer());
  const imageKey = await crypto.subtle.importKey("raw", fromBase64(key), "AES-GCM", false, ["decrypt"]);
  const image = (await decrypt(imageKey, file, sealed)).slice(0, size);
  return URL.createObjectURL(new Blob([image], { type: "image/webp" }));
};

// The list of private photos, or nothing if this key has no access.
const loadPhotos = async (key) => {
  const index = await (await download("index.json", { cache: "no-cache" })).json();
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
  return (size) => {
    if (!addresses.has(size)) {
      const address = loadImage(sizes[size]);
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

const createItem = ({ name, year, caption, width, height, thumbnail, large }) => {
  const label = `${caption}, ${year} (private)`;
  const image = Object.assign(new Image(width, height), { alt: label, src: emptyImage(width, height) });
  const link = document.createElement("a");
  link.id = `private-${encodeURIComponent(name)}`;
  link.href = `#${link.id}`;
  Object.assign(link.dataset, { width, height, caption: label });
  // The viewer calls it too.
  link.decryptPhoto = photoLoader({ thumbnail, large });
  link.append(image);
  thumbnailLoader.observe(link);

  const item = document.createElement("li");
  Object.assign(item.dataset, { country: caption.split(", ").pop(), year, visibility: "Private" });
  item.append(link);
  return item;
};

// Before the public photos of the same place and year, or else before those of that year and older ones.
const itemAfter = ({ caption, year }, publicItems) => (
  publicItems.find((item) => item.querySelector("a").dataset.caption === `${caption}, ${year}`)
  ?? publicItems.find((item) => item.dataset.year <= year)
  ?? null
);

const addPhotos = (photos) => {
  const publicItems = [...gallery.children];
  for (const photo of photos) gallery.insertBefore(createItem(photo), itemAfter(photo, publicItems));
  // Its place is taken by the filter for public and private photos.
  openButton.hidden = true;
  gallery.dispatchEvent(new Event("photoschange"));
  const isLinked = photos.some(({ name }) => location.hash === `#private-${encodeURIComponent(name)}`);
  if (isLinked) dispatchEvent(new HashChangeEvent("hashchange"));
};

const isUnlocked = () => openButton.hidden;
const uncoverGallery = () => root.removeAttribute("data-unlocking");

const showPrivatePhotos = async (key) => {
  const photos = await loadPhotos(key);
  if (!photos) return "unknown";
  // Another key was entered while this one was still being checked.
  if (isUnlocked()) return undefined;
  // Photos that arrive with the page are just there. Later ones move in.
  if (root.hasAttribute("data-unlocking")) addPhotos(photos);
  else animateListChange(gallery, () => addPhotos(photos));
  await saveKey(key);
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
  input.setAttribute("aria-invalid", String(!UNFINISHED.includes(state)));
  submitButton.disabled = !["complete", "failed"].includes(state);
};

const checkInput = () => {
  const key = findKey(input.value);
  showState(key ? problemOf(key) ?? "complete" : "empty", key);
};

const openDialog = () => {
  root.dataset.askingForKey = "";
  dialog.showModal();
};

const unlockFromForm = async (event) => {
  event.preventDefault();
  if (form.hasAttribute("aria-busy")) return;
  const text = input.value;
  form.setAttribute("aria-busy", "true");
  // The field is empty when the photos for the saved key could not be loaded.
  const problem = await unlock(text ? importKey(findKey(text)) : savedKey());
  form.removeAttribute("aria-busy");
  if (!problem) {
    input.value = "";
    dialog.close();
    document.querySelector('[data-filter="visibility"] .filter-button').focus();
  } else if (input.value === text) {
    input.focus();
    showState(problem);
  }
};

const answerKeys = (event) => {
  // Safari 15.4 keeps the dialog open while the focus is in the text field.
  if (event.key === "Escape") dialog.close();
  if (event.key !== "Enter") return;
  event.preventDefault();
  submitButton.click();
};

const unlockWithSavedKey = async () => {
  const key = await savedKey();
  const problem = key && await unlock(key);
  // Another key was entered and saved while this one was still being checked.
  if (!problem || isUnlocked()) return;
  if (problem === "unknown") await deleteKey();
  if (!input.value) showState(problem);
};

const unlockWithLink = async (text) => {
  const problem = problemOf(text) ? "incomplete" : await unlock(importKey(text));
  // It may be an old link of someone who has a newer key.
  if (problem) await unlockWithSavedKey();
  // Someone who is already entering another key is not interrupted.
  if (isUnlocked() || input.value) return;
  input.value = text;
  if (problem === "incomplete") checkInput();
  else showState(problem);
  if (!dialog.open) openDialog();
};

const unlockOnArrival = async () => {
  const linkedKey = location.hash.startsWith("#key=") ? findKey(location.hash) : undefined;
  // Out of the address, so nobody shares the key along with it.
  if (linkedKey !== undefined) history.replaceState(null, "", location.pathname + location.search);
  setTimeout(uncoverGallery, LONGEST_WAIT);
  await (linkedKey ? unlockWithLink(linkedKey) : unlockWithSavedKey());
  uncoverGallery();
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
dialog.addEventListener("close", () => delete root.dataset.askingForKey);
// A personal link opened while the page is already there.
addEventListener("hashchange", () => {
  if (location.hash.startsWith("#key=")) location.reload();
});
dialog.dataset.ready = "";
unlockOnArrival();

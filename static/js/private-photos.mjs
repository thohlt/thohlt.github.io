import { animateListChange } from "./motion.mjs";

const STORAGE_KEY = "photo-key";
const KEY = /(?:^|=)([\w-]{22})$/;
const FOLDER = "/photography/private/";
const LONGEST_WAIT = 2000;
const PROBLEMS = {
  incomplete: "This key is not complete. It has 22 characters.",
  unknown: "This key does not work, or not anymore. Ask me for a new one.",
  failed: "The photos could not be loaded. Check your connection and try again.",
};

const root = document.documentElement;
const gallery = document.querySelector(".gallery");
const openButton = document.querySelector(".private-button");
const dialog = document.querySelector(".private-photos");
const form = dialog.querySelector("form");
const input = form.querySelector("input");
const problemText = form.querySelector("[role=alert]");
const forgetButton = dialog.querySelector(".private-forget");

// The format of the files is in private-photos/seal.mjs.
const fromBase64Url = (text) => {
  const characters = atob(text.replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(characters, (character) => character.charCodeAt(0));
};

const toBase64Url = (bytes) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=/g, "");

const derive = async (secret, purpose, length) => {
  const info = new TextEncoder().encode(purpose);
  const algorithm = { name: "HKDF", hash: "SHA-256", salt: new Uint8Array(), info };
  return new Uint8Array(await crypto.subtle.deriveBits(algorithm, secret, length * 8));
};

const decryptionKey = (bytes) => crypto.subtle.importKey("raw", bytes, "AES-GCM", false, ["decrypt"]);

const decrypt = async (response, key) => {
  if (!response.ok) throw new Error(`Status ${response.status}`);
  const file = new Uint8Array(await response.arrayBuffer());
  return crypto.subtle.decrypt({ name: "AES-GCM", iv: file.subarray(0, 12) }, key, file.subarray(12));
};

// The list of photos and the key of their files, or nothing if the person has no access.
const loadIndex = async (personKey) => {
  const secret = await crypto.subtle.importKey("raw", fromBase64Url(personKey), "HKDF", false, ["deriveBits"]);
  const response = await fetch(FOLDER + toBase64Url(await derive(secret, "file name", 16)), { cache: "no-cache" });
  if (response.status === 404) return undefined;
  const index = await decrypt(response, await decryptionKey(await derive(secret, "encryption", 32)));
  const { key, photos } = JSON.parse(new TextDecoder().decode(index));
  return { photos, key: await decryptionKey(fromBase64Url(key)) };
};

// Returns the address of the photo in the browser's memory. A failed photo is tried again the next time.
const photoLoader = (files, key) => {
  const addresses = new Map();
  const load = async (name) => {
    const photo = await decrypt(await fetch(FOLDER + name), key);
    return URL.createObjectURL(new Blob([photo], { type: "image/webp" }));
  };
  return (size) => {
    if (!addresses.has(size)) {
      const address = load(files[size]);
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

const createItem = ({ name, year, caption, width, height, thumbnail, large }, key) => {
  const label = `${caption}, ${year} (private)`;
  const image = Object.assign(new Image(width, height), { alt: label, src: emptyImage(width, height) });
  const link = document.createElement("a");
  link.id = `private-${encodeURIComponent(name)}`;
  link.href = `#${link.id}`;
  Object.assign(link.dataset, { width, height, caption: label });
  // The viewer calls it too.
  link.decryptPhoto = photoLoader({ thumbnail, large }, key);
  link.append(image);
  thumbnailLoader.observe(link);

  const item = document.createElement("li");
  Object.assign(item.dataset, { country: caption.split(", ").pop(), year });
  item.append(link);
  return item;
};

// Before the public photos of the same place and year, or else before those of that year and older ones.
const itemAfter = ({ caption, year }, publicItems) => (
  publicItems.find((item) => item.querySelector("a").dataset.caption === `${caption}, ${year}`)
  ?? publicItems.find((item) => item.dataset.year <= year)
  ?? null
);

const addPhotos = ({ photos, key }) => {
  const publicItems = [...gallery.children];
  for (const photo of photos) gallery.insertBefore(createItem(photo, key), itemAfter(photo, publicItems));
  gallery.dispatchEvent(new Event("photoschange"));
  const isLinked = photos.some(({ name }) => location.hash === `#private-${encodeURIComponent(name)}`);
  if (isLinked) dispatchEvent(new HashChangeEvent("hashchange"));
};

const storedKey = () => {
  try {
    return localStorage.getItem(STORAGE_KEY);
  } catch {
    return null;
  }
};

const isUnlocked = () => dialog.hasAttribute("data-unlocked");
const uncoverGallery = () => root.removeAttribute("data-unlocking");

const markUnlocked = (count) => {
  openButton.dataset.unlocked = "";
  dialog.dataset.unlocked = "";
  dialog.querySelector(".private-count").textContent = count === 1 ? "1 private photo is" : `${count} private photos are`;
};

// Returns what went wrong, if anything did.
const unlock = async (key) => {
  const index = await loadIndex(key).catch(() => "failed");
  if (index === "failed") return "failed";
  if (!index) return "unknown";
  // A key was entered while the saved one was still being checked.
  if (isUnlocked()) return undefined;
  try {
    localStorage.setItem(STORAGE_KEY, key);
  } catch {}
  // Photos that arrive with the page are just there. Later ones move in.
  if (root.hasAttribute("data-unlocking")) addPhotos(index);
  else animateListChange(gallery, () => addPhotos(index));
  markUnlocked(index.photos.length);
  return undefined;
};

const showProblem = (problem) => {
  problemText.textContent = problem ? PROBLEMS[problem] : "";
  input.setAttribute("aria-invalid", String(Boolean(problem)));
};

const openDialog = () => {
  forgetButton.hidden = !isUnlocked() && storedKey() === null;
  dialog.showModal();
};

const answerClick = ({ target }) => {
  if (target === dialog || target.closest(".private-close")) dialog.close();
  if (!target.closest(".private-forget")) return;
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch {}
  location.reload();
};

const unlockFromForm = async (event) => {
  event.preventDefault();
  if (form.hasAttribute("aria-busy")) return;
  showProblem();
  const key = input.value.trim().match(KEY)?.[1];
  form.setAttribute("aria-busy", "true");
  const problem = key ? await unlock(key) : "incomplete";
  form.removeAttribute("aria-busy");
  showProblem(problem);
  if (problem) input.focus();
  else dialog.close();
};

const explainOldKey = (key, problem, isLinked) => {
  // Someone who is already entering another key is not interrupted.
  if (isUnlocked() || input.value) return;
  input.value = key;
  showProblem(problem);
  if (isLinked && !dialog.open) openDialog();
};

const unlockOnArrival = async () => {
  const linkedKey = location.hash.startsWith("#key=") ? location.hash.slice("#key=".length) : undefined;
  // Out of the address, so nobody shares the key along with it.
  if (linkedKey !== undefined) history.replaceState(null, "", location.pathname + location.search);
  const key = linkedKey ?? storedKey();
  if (key === null) return;
  setTimeout(uncoverGallery, LONGEST_WAIT);
  const problem = KEY.test(key) ? await unlock(key) : "incomplete";
  uncoverGallery();
  if (problem) explainOldKey(key, problem, linkedKey !== undefined);
};

openButton.addEventListener("click", openDialog);
form.addEventListener("submit", unlockFromForm);
dialog.addEventListener("click", answerClick);
// Safari 15.4 keeps the dialog open while the focus is in the input.
input.addEventListener("keydown", ({ key }) => {
  if (key === "Escape") dialog.close();
});
// A personal link opened while the page is already there.
addEventListener("hashchange", () => {
  if (location.hash.startsWith("#key=")) location.reload();
});
dialog.dataset.ready = "";
unlockOnArrival();

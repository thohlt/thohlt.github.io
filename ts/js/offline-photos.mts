// Lets the visitor of the app keep all photos on the device. The service worker downloads them.
import { numberIn } from "./data.mjs";
import { find } from "./elements.mjs";

// As in sw.ts: while it exists, the photos are wanted.
const PHOTOS = "photos-1";

const box = find(HTMLElement, "#offline-photos");
const button = find(HTMLButtonElement, "button", box);
const progress = find(HTMLProgressElement, "progress", box);
const status = find(HTMLElement, '[role="status"]', box);
let areWanted = false;

const showWish = (): void => {
  button.textContent = areWanted ? "Remove the photos" : "Keep all photos";
  progress.hidden = !areWanted;
  status.textContent = "";
};

const showProgress = (count: number, total: number): void => {
  progress.max = total;
  progress.value = count;
  progress.hidden = count === total;
  // Screen readers get the end, not every step.
  if (count === total) status.textContent = `All ${total} photos are on this device.`;
};

const download = async (): Promise<void> => {
  const { active } = await navigator.serviceWorker.ready;
  const { port1, port2 } = new MessageChannel();
  port1.addEventListener("message", ({ data }: MessageEvent<unknown>) => {
    if (!areWanted) return;
    if (data === "failed") status.textContent = "Some photos could not be loaded. The app tries again when you open it with a connection.";
    else showProgress(numberIn(data, "count"), numberIn(data, "total"));
  });
  port1.start();
  active?.postMessage("keep photos", [port2]);
};

const keep = async (): Promise<void> => {
  await navigator.locks.request(PHOTOS, () => caches.open(PHOTOS));
  // Otherwise the browser may delete them when space runs out. Firefox asks the visitor, so nothing waits for the answer.
  // Safari for Linux, which runs the tests, does not have it.
  if ("storage" in navigator) void navigator.storage.persist();
  await download();
};

const toggle = async (): Promise<void> => {
  areWanted = !areWanted;
  showWish();
  await (areWanted ? keep() : navigator.locks.request(PHOTOS, () => caches.delete(PHOTOS)));
};

const start = async (): Promise<void> => {
  areWanted = await caches.has(PHOTOS);
  showWish();
  button.addEventListener("click", () => { void toggle(); });
  if (areWanted) await download();
};

if ("serviceWorker" in navigator) void start();
else box.hidden = true;

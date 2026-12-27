// Offers the installation where the browser lets a page start it. Everywhere else, the page explains the way.
import { find } from "./elements.mjs";

const box = find(HTMLElement, "#install");
const button = find(HTMLButtonElement, "button", box);
const status = find(HTMLElement, '[role="status"]', box);
let offer: InstallOffer | undefined;

const install = async (): Promise<void> => {
  try {
    await (navigator.install ? navigator.install() : offer?.prompt());
  } catch {
    // The visitor changed their mind.
  }
};

const isApp = "app" in document.documentElement.dataset;
box.hidden = isApp || !navigator.install;

// Chrome and Edge before 158, and other browsers based on them.
addEventListener("beforeinstallprompt", (event) => {
  event.preventDefault();
  offer = event;
  box.hidden = isApp;
});

addEventListener("appinstalled", () => {
  status.textContent = "Installed. You find the app next to your other apps.";
});

button.addEventListener("click", () => { void install(); });

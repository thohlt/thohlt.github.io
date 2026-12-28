// Offers the installation where the browser lets a page start it. Everywhere else, the page explains the way.
import { find } from "./elements.mjs";

const box = find(HTMLElement, "#install");
const button = find(HTMLButtonElement, "button", box);
const status = find(HTMLElement, '[role="status"]', box);
let offer: InstallOffer | undefined;

const install = async (): Promise<void> => {
  try {
    await offer?.prompt();
  } catch {
    // The visitor changed their mind.
  }
};

// Only in Chrome, Edge and other browsers based on Chromium.
addEventListener("beforeinstallprompt", (event) => {
  event.preventDefault();
  offer = event;
  box.hidden = "app" in document.documentElement.dataset;
});

addEventListener("appinstalled", () => {
  status.textContent = "Installed. You find the app next to your other apps.";
});

button.addEventListener("click", () => { void install(); });

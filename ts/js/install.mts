// Offers the installation where the browser lets a page start it. Everywhere else, the page explains the way.
import { find } from "./elements.mjs";

const box = find(HTMLElement, "#install");
const button = find(HTMLButtonElement, "button", box);
const status = find(HTMLElement, '[role="status"]', box);

const install = async (): Promise<void> => {
  try {
    await navigator.install?.();
  } catch {
    // The visitor changed their mind.
  }
};

box.hidden = "app" in document.documentElement.dataset || !navigator.install;

addEventListener("appinstalled", () => {
  status.textContent = "Installed. You find the app next to your other apps.";
});

button.addEventListener("click", () => { void install(); });

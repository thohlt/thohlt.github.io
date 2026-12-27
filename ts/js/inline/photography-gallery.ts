import type { Place } from "../private-photos.mjs";

// Keep the places of the private photos free, so nothing moves when they arrive.
try {
  const places = JSON.parse(localStorage.getItem("private-photos")!) as Place[] | null ?? [];
  for (const { before, ratio, ...details } of places) {
    const place = document.createElement("li");
    place.className = "gallery-place";
    place.setAttribute("aria-hidden", "true");
    place.style.setProperty("--ratio", String(ratio));
    Object.assign(place.dataset, details);
    document.querySelector(".gallery")!.insertBefore(place, document.getElementById(before!)?.parentElement ?? null);
  }
  const isUnlocked = localStorage.getItem("private-photos") !== null;
  document.getElementById("enter-key")!.hidden = isUnlocked;
  document.getElementById("saved-key")!.hidden = !isUnlocked;
  document.querySelector<HTMLElement>('[data-filter="visibility"]')!.hidden = !places.length;
} catch {}
// Without private-photos.mts, they would stay empty.
addEventListener("load", () => {
  if (document.querySelector(".private-photos[data-ready]")) return;
  for (const place of document.querySelectorAll(".gallery-place")) place.remove();
  document.querySelector(".gallery")!.dispatchEvent(new Event("photoschange"));
});
// Start loading a linked photo before lightbox.mts runs.
if ("openingPhoto" in document.documentElement.dataset) {
  const { srcset, sizes } = document.getElementById(location.hash.slice(1))?.dataset ?? {};
  if (srcset) Object.assign(new Image(), { sizes, srcset });
}

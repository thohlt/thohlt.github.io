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
// Filter before the first paint. gallery-filter.mts takes over from here.
{
  const form = document.querySelector(".gallery-filter")!;
  const items = [...document.querySelectorAll<HTMLElement>(".gallery > li")];
  const names = [...form.querySelectorAll<HTMLElement>(".filter")].map(({ dataset }) => dataset.filter as FilterName);
  const fromAddress: WantedFilters = Object.fromEntries([...new URLSearchParams(location.search)].filter(([name, value]) => names.includes(name as FilterName) && value));
  const readSaved = () => {
    try {
      return JSON.parse(localStorage.getItem("photo-filters")!) as WantedFilters | null ?? {};
    } catch {
      return {};
    }
  };
  const needsKey = (name: FilterName, value: string | undefined) => name === "visibility" || !items.some(({ dataset }) => dataset[name] === value && dataset.visibility === "Public");
  // Otherwise it is a link with other filters. What needs a key may be missing in the address.
  const isOwnAddress = (saved: WantedFilters) => !Object.keys(fromAddress).length || names.every((name) => (
    fromAddress[name] === saved[name] || (!fromAddress[name] && needsKey(name, saved[name]))
  ));
  window.wantedFilters = () => {
    const saved = readSaved();
    return isOwnAddress(saved) ? saved : fromAddress;
  };

  const known = (Object.entries(window.wantedFilters()) as [FilterName, string][]).filter(([name, value]) => names.includes(name) && items.some(({ dataset }) => dataset[name] === value));
  const matches = ({ dataset }: HTMLElement) => known.every(([name, value]) => dataset[name] === value);
  const linked = document.getElementById(location.hash.slice(1))?.closest<HTMLElement>(".gallery > li");
  if (!linked || matches(linked)) {
    for (const item of items) item.hidden = !matches(item);
    for (const [name, value] of known) document.getElementById(`${name}-value`)!.textContent = value;
  }
  // Only a choice from before gallery-filter.mts has loaded gets here.
  form.addEventListener("submit", (event) => {
    const submitter = (event as SubmitEvent).submitter as HTMLButtonElement;
    try {
      localStorage.setItem("photo-filters", JSON.stringify({ ...window.wantedFilters!(), [submitter.name]: submitter.value }));
    } catch {}
  });
}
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

// What is not there or damaged is an empty text.
const textIn = (data: unknown, name: string): string => {
  const value: unknown = typeof data === "object" && data ? Reflect.get(data, name) : "";
  return typeof value === "string" || typeof value === "number" ? String(value) : "";
};

// Firefox warns of an empty id.
const elementWith = (id: string): HTMLElement | null => (id === "" ? null : document.getElementById(id));

// Keep the places of the private photos free, so nothing moves when they arrive.
try {
  // private-photos.mts wrote it.
  const saved: unknown = JSON.parse(localStorage.getItem("private-photos") ?? "[]");
  const places: unknown[] = Array.isArray(saved) ? saved : [];
  for (const data of places) {
    const place = document.createElement("li");
    place.className = "gallery-place";
    place.setAttribute("aria-hidden", "true");
    place.style.setProperty("--ratio", textIn(data, "ratio"));
    for (const name of ["country", "year", "visibility"] as const) place.dataset[name] = textIn(data, name);
    const next = elementWith(textIn(data, "before"));
    document.querySelector(".gallery")?.insertBefore(place, next?.parentElement ?? null);
  }
  const isUnlocked = localStorage.getItem("private-photos") !== null;
  document.getElementById("enter-key")?.toggleAttribute("hidden", isUnlocked);
  document.getElementById("saved-key")?.toggleAttribute("hidden", !isUnlocked);
  document.querySelector('[data-filter="visibility"]')?.toggleAttribute("hidden", places.length === 0);
} catch {}
// Filter before the first paint. gallery-filter.mts takes over from here.
{
  const items = [...document.querySelectorAll(".gallery > li")].filter((item) => item instanceof HTMLElement);
  const names = (["country", "visibility", "year"] as const).filter((name) => document.querySelector(`[data-filter="${name}"]`));
  const query = new URLSearchParams(location.search);
  const fromAddress: WantedFilters = {};
  for (const name of names) {
    const value = query.getAll(name).findLast(Boolean);
    if (value !== undefined) fromAddress[name] = value;
  }
  const savedFilters = (): WantedFilters => {
    const filters: WantedFilters = {};
    try {
      const saved: unknown = JSON.parse(localStorage.getItem("photo-filters") ?? "{}");
      for (const name of names) {
        const value = textIn(saved, name);
        if (value !== "") filters[name] = value;
      }
    } catch {}
    return filters;
  };
  const needsKey = (name: FilterName, value: string | undefined): boolean => name === "visibility" || !items.some(({ dataset }) => dataset[name] === value && dataset.visibility === "Public");
  // Otherwise it is a link with other filters. What needs a key may be missing in the address.
  const isOwnAddress = (saved: WantedFilters): boolean => Object.keys(fromAddress).length === 0 || names.every((name) => (
    fromAddress[name] === saved[name] || (fromAddress[name] === undefined && needsKey(name, saved[name]))
  ));
  const wantedFilters = (): WantedFilters => {
    const saved = savedFilters();
    return isOwnAddress(saved) ? saved : fromAddress;
  };
  window.wantedFilters = wantedFilters;

  const wanted = wantedFilters();
  const known = names.filter((name) => wanted[name] !== undefined && items.some(({ dataset }) => dataset[name] === wanted[name]));
  const matches = ({ dataset }: HTMLElement): boolean => known.every((name) => dataset[name] === wanted[name]);
  const linked = elementWith(location.hash.slice(1))?.closest(".gallery > li");
  if (!(linked instanceof HTMLElement) || matches(linked)) {
    for (const item of items) item.hidden = !matches(item);
    for (const name of known) document.getElementById(`${name}-value`)?.replaceChildren(wanted[name] ?? "");
  }
  // Until gallery-filter.mts has loaded, a click only opens and closes a filter.
  document.addEventListener("click", ({ target, defaultPrevented }) => {
    const button = target instanceof Element ? target.closest(".filter-button") : null;
    if (!button || defaultPrevented) return;
    const isOpen = button.nextElementSibling?.toggleAttribute("hidden") === false;
    button.setAttribute("aria-expanded", String(isOpen));
  });
  // Only a choice from before gallery-filter.mts has loaded gets here.
  document.addEventListener("submit", ({ submitter }) => {
    if (!(submitter instanceof HTMLButtonElement) || !submitter.closest(".gallery-filter")) return;
    try {
      localStorage.setItem("photo-filters", JSON.stringify({ ...wantedFilters(), [submitter.name]: submitter.value }));
    } catch {}
  });
}
// Without private-photos.mts, they would stay empty.
addEventListener("load", () => {
  if (document.querySelector(".private-photos[data-ready]")) return;
  for (const place of document.querySelectorAll(".gallery-place")) place.remove();
  document.querySelector(".gallery")?.dispatchEvent(new Event("photoschange"));
});
// Start loading a linked photo before lightbox.mts runs.
if ("openingPhoto" in document.documentElement.dataset) {
  const { srcset = "", sizes = "" } = elementWith(location.hash.slice(1))?.dataset ?? {};
  if (srcset !== "") Object.assign(new Image(), { sizes, srcset });
}

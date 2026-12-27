import { animateListChange } from "./motion.mjs";
import { setUpMenu } from "./popover-menu.mjs";

interface Filter {
  element: HTMLElement;
  name: FilterName;
  button: HTMLButtonElement;
  menu: HTMLElement;
}

const root = document.documentElement;
const count = document.querySelector(".gallery-count")!;
const gallery = document.querySelector<HTMLElement>(".gallery")!;
const SAVED = "photo-filters";
const filters = [...document.querySelectorAll<HTMLElement>(".filter")].map((element): Filter => ({
  element,
  name: element.dataset.filter as FilterName,
  button: element.querySelector(".filter-button")!,
  menu: element.querySelector(".filter-menu")!,
}));

// From the address or the last visit. A photo that has one may arrive later, because it is private.
const wantedValues = new Map<Filter, string | undefined>();

const choicesOf = ({ menu }: Filter) => [...menu.children] as HTMLButtonElement[];
const pressedChoice = (filter: Filter) => choicesOf(filter).find((choice) => choice.getAttribute("aria-pressed") === "true");
const valueOf = (filter: Filter) => pressedChoice(filter)!.value;

const select = (filter: Filter, value: string | undefined) => {
  const choices = choicesOf(filter);
  const picked = choices.find((choice) => choice.value === value);
  if (!picked) return;
  for (const choice of choices) choice.setAttribute("aria-pressed", String(choice === picked));
  filter.button.firstElementChild!.textContent = picked.textContent;
};

const countText = (visible: number, total: number) => (visible === total ? `${total} photos` : `${visible} of ${total} photos`);

// GitHub sees the address, but must not see the places and years that only private photos have.
const isSecret = (items: HTMLElement[], name: FilterName, value: string) => name !== "visibility" && items.every(({ dataset }) => dataset[name] !== value || dataset.visibility === "Private");

const applyFilters = () => {
  const items = [...gallery.children] as HTMLElement[];
  const query = new URLSearchParams(location.search);
  for (const filter of filters) {
    const value = valueOf(filter);
    if (value && !isSecret(items, filter.name, value)) query.set(filter.name, value);
    else query.delete(filter.name);
  }

  for (const item of items) {
    item.hidden = filters.some((filter) => valueOf(filter) && item.dataset[filter.name] !== valueOf(filter));
  }

  const visible = items.filter((item) => !item.hidden).length;
  count.textContent = countText(visible, items.length);
  history.replaceState(null, "", location.pathname + (String(query) ? `?${query}` : "") + location.hash);
};

const hasSavedKey = () => {
  try {
    return localStorage.getItem("private-photos") !== null;
  } catch {
    return false;
  }
};

const save = (choices: [FilterName, string][]) => {
  try {
    if (choices.length) localStorage.setItem(SAVED, JSON.stringify(Object.fromEntries(choices)));
    else localStorage.removeItem(SAVED);
  } catch {}
};

const saveFilters = () => {
  // Also what waits for private photos that could not be loaded this time.
  const waiting = (filter: Filter) => hasSavedKey() && wantedValues.get(filter);
  save(filters.map((filter) => [filter.name, valueOf(filter) || waiting(filter)]).filter(([, value]) => value) as [FilterName, string][]);
};

const forgetPrivateChoices = () => {
  wantedValues.clear();
  const items = [...gallery.children] as HTMLElement[];
  try {
    const saved = Object.entries(JSON.parse(localStorage.getItem(SAVED)!) as WantedFilters | null ?? {}) as [FilterName, string][];
    save(saved.filter(([name, value]) => name !== "visibility" && !isSecret(items, name, value)));
  } catch {}
};

const setUpFilter = (filter: Filter) => {
  // Absolute, so the menu scrolls along with its button: from the page in the top layer, otherwise from the filter.
  const closeMenu = setUpMenu(filter.button, filter.menu, ({ bottom, left, right }, inTopLayer) => {
    const origin = (inTopLayer ? root : filter.element).getBoundingClientRect();
    // Near the right edge of a phone, the menu would reach out of the screen.
    const isOnTheRight = left > root.clientWidth / 2;
    return {
      position: "absolute",
      insetBlockStart: `${bottom - origin.top}px`,
      insetInlineStart: isOnTheRight ? "auto" : `${left - origin.left}px`,
      insetInlineEnd: isOnTheRight ? `${origin.right - right}px` : "auto",
    };
  });
  filter.menu.addEventListener("click", (event) => {
    const choice = (event.target as Element).closest("button");
    if (!choice) return;
    wantedValues.delete(filter);
    // Before this module runs, a choice submits the form and arrives in the address.
    event.preventDefault();
    closeMenu();
    filter.button.focus();
    animateListChange(gallery, () => {
      // The new text can wrap the line above the photos, which moves them too.
      select(filter, choice.value);
      applyFilters();
      saveFilters();
    });
  });
};

// Countries from A to Z, years from the newest on, like the ones in the template.
const compareChoices = ({ name }: Filter) => (a: HTMLButtonElement, b: HTMLButtonElement) => (name === "year" ? Number(b.value) - Number(a.value) : a.value.localeCompare(b.value, "en"));

const createChoice = (filter: Filter, value: string) => {
  const choice = choicesOf(filter)[0]!.cloneNode() as HTMLButtonElement;
  choice.value = value;
  choice.textContent = value;
  choice.setAttribute("aria-pressed", "false");
  return choice;
};

// Private photos can add choices, and take them away again.
const updateChoices = (filter: Filter) => {
  const [all, ...choices] = choicesOf(filter) as [HTMLButtonElement, ...HTMLButtonElement[]];
  const values = new Set(([...gallery.children] as HTMLElement[]).map((item) => item.dataset[filter.name]!));
  const kept = choices.filter(({ value }) => values.has(value));
  for (const { value } of kept) values.delete(value);
  const added = [...values].map((value) => createChoice(filter, value));
  // Moving the choices of an open menu would drop its focus.
  if (added.length || kept.length < choices.length) {
    filter.menu.replaceChildren(all, ...[...kept, ...added].sort(compareChoices(filter)));
  }
  // With one choice there is nothing to choose.
  filter.element.hidden = kept.length + added.length < 2;
  if (filter.element.hidden || !pressedChoice(filter)) select(filter, "");
};

const update = () => {
  for (const filter of filters) {
    updateChoices(filter);
    if (!filter.element.hidden) select(filter, wantedValues.get(filter));
  }
  applyFilters();
  // A linked photo is shown whatever was chosen.
  if (!document.getElementById(location.hash.slice(1))?.closest(".gallery > [hidden]")) return;
  wantedValues.clear();
  for (const filter of filters) select(filter, "");
  applyFilters();
};

const restoreFilters = () => {
  const wanted = window.wantedFilters?.() ?? {};
  for (const filter of filters) {
    wantedValues.set(filter, wanted[filter.name]);
    select(filter, "");
  }
  update();
};

for (const filter of filters) setUpFilter(filter);
gallery.addEventListener("photoschange", () => {
  const isLocked = !hasSavedKey() && !gallery.querySelector('[data-visibility="Private"]');
  if (isLocked) forgetPrivateChoices();
  update();
});
// Chrome prepares the page when the pointer is on a link to it. Another choice may be saved since then.
document.addEventListener("prerenderingchange", restoreFilters);
restoreFilters();

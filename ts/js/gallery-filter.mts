import { optionalTextIn } from "./data.mjs";
import { find, findAll, findAround } from "./elements.mjs";
import { animateListChange } from "./motion.mjs";
import { setUpMenu } from "./popover-menu.mjs";

interface Filter {
  element: HTMLElement;
  name: FilterName;
  button: HTMLElement;
  value: HTMLElement;
  menu: HTMLElement;
}

const root = document.documentElement;
const count = find(HTMLElement, ".gallery-count");
const gallery = find(HTMLElement, ".gallery");
const SAVED = "photo-filters";
const NAMES: readonly FilterName[] = ["country", "visibility", "year"];
const filters = findAll(HTMLElement, ".filter").flatMap((element): Filter[] => {
  const name = NAMES.find((known) => known === element.dataset.filter);
  if (name === undefined) return [];
  return [{
    element,
    name,
    button: find(HTMLElement, ".filter-button", element),
    value: find(HTMLElement, ".filter-button > span", element),
    menu: find(HTMLElement, ".filter-menu", element),
  }];
});

// From the address or the last visit. A photo that has one may arrive later, because it is private.
const wantedValues = new Map<Filter, string | undefined>();

const itemsOfGallery = (): HTMLElement[] => findAll(HTMLElement, ".gallery > li");
const choicesOf = ({ menu }: Filter): HTMLButtonElement[] => findAll(HTMLButtonElement, "button", menu);
const pressedChoice = (filter: Filter): HTMLButtonElement | undefined => choicesOf(filter).find((choice) => choice.getAttribute("aria-pressed") === "true");
const valueOf = (filter: Filter): string => pressedChoice(filter)?.value ?? "";

const select = (filter: Filter, value: string | undefined): void => {
  const choices = choicesOf(filter);
  const picked = choices.find((choice) => choice.value === value);
  if (!picked) return;
  for (const choice of choices) choice.setAttribute("aria-pressed", String(choice === picked));
  filter.value.textContent = picked.textContent;
};

const countText = (visible: number, total: number): string => (visible === total ? `${total} photos` : `${visible} of ${total} photos`);

// GitHub sees the address, but must not see the places and years that only private photos have.
const isSecret = (items: HTMLElement[], name: FilterName, value: string): boolean => name !== "visibility" && items.every(({ dataset }) => dataset[name] !== value || dataset.visibility === "Private");

const applyFilters = (): void => {
  const items = itemsOfGallery();
  const query = new URLSearchParams(location.search);
  for (const filter of filters) {
    const value = valueOf(filter);
    if (value !== "" && !isSecret(items, filter.name, value)) query.set(filter.name, value);
    else query.delete(filter.name);
  }

  for (const item of items) {
    item.hidden = filters.some((filter) => valueOf(filter) !== "" && item.dataset[filter.name] !== valueOf(filter));
  }

  const visible = items.filter((item) => item.hidden === false).length;
  count.textContent = countText(visible, items.length);
  history.replaceState(null, "", location.pathname + (String(query) === "" ? "" : `?${String(query)}`) + location.hash);
};

const hasSavedKey = (): boolean => {
  try {
    return localStorage.getItem("private-photos") !== null;
  } catch {
    return false;
  }
};

const save = (choices: WantedFilters): void => {
  try {
    if (Object.keys(choices).length > 0) localStorage.setItem(SAVED, JSON.stringify(choices));
    else localStorage.removeItem(SAVED);
  } catch {}
};

const saveFilters = (): void => {
  const choices: WantedFilters = {};
  for (const filter of filters) {
    // Also what waits for private photos that could not be loaded this time.
    const waiting = hasSavedKey() ? wantedValues.get(filter) ?? "" : "";
    const value = valueOf(filter) === "" ? waiting : valueOf(filter);
    if (value !== "") choices[filter.name] = value;
  }
  save(choices);
};

const forgetPrivateChoices = (): void => {
  wantedValues.clear();
  const items = itemsOfGallery();
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(SAVED) ?? "{}");
    const choices: WantedFilters = {};
    for (const { name } of filters) {
      const value = optionalTextIn(saved, name);
      if (value !== undefined && name !== "visibility" && !isSecret(items, name, value)) choices[name] = value;
    }
    save(choices);
  } catch {}
};

const setUpFilter = (filter: Filter): void => {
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
    const choice = findAround(HTMLButtonElement, event, "button");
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
const compareChoices = ({ name }: Filter) => (a: HTMLButtonElement, b: HTMLButtonElement): number => (name === "year" ? Number(b.value) - Number(a.value) : a.value.localeCompare(b.value, "en"));

const createChoice = ({ name }: Filter, value: string): HTMLButtonElement => {
  const choice = Object.assign(document.createElement("button"), { type: "submit", name, value, textContent: value });
  choice.setAttribute("aria-pressed", "false");
  return choice;
};

// Private photos can add choices, and take them away again.
const updateChoices = (filter: Filter): void => {
  const [all, ...choices] = choicesOf(filter);
  const values = new Set(itemsOfGallery().flatMap(({ dataset }) => dataset[filter.name] ?? []));
  const kept = choices.filter(({ value }) => values.has(value));
  for (const { value } of kept) values.delete(value);
  const added = [...values].map((value) => createChoice(filter, value));
  // Moving the choices of an open menu would drop its focus.
  if (all && (added.length > 0 || kept.length < choices.length)) {
    filter.menu.replaceChildren(all, ...[...kept, ...added].sort(compareChoices(filter)));
  }
  // With one choice there is nothing to choose.
  filter.element.hidden = kept.length + added.length < 2;
  if (filter.element.hidden || !pressedChoice(filter)) select(filter, "");
};

const update = (): void => {
  for (const filter of filters) {
    updateChoices(filter);
    if (filter.element.hidden === false) select(filter, wantedValues.get(filter));
  }
  applyFilters();
  // A linked photo is shown whatever was chosen.
  if (!document.getElementById(location.hash.slice(1))?.closest(".gallery > [hidden]")) return;
  wantedValues.clear();
  for (const filter of filters) select(filter, "");
  applyFilters();
};

const restoreFilters = (): void => {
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

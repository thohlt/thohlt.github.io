import { animateListChange } from "./motion.mjs";
import { setUpMenu } from "./popover-menu.mjs";

interface Filter {
  element: HTMLElement;
  name: "country" | "visibility" | "year";
  button: HTMLButtonElement;
  menu: HTMLElement;
}

const root = document.documentElement;
const count = document.querySelector(".gallery-count")!;
const gallery = document.querySelector<HTMLElement>(".gallery")!;
const params = new URLSearchParams(location.search);
const filters = [...document.querySelectorAll<HTMLElement>(".filter")].map((element): Filter => ({
  element,
  name: element.dataset.filter as Filter["name"],
  button: element.querySelector(".filter-button")!,
  menu: element.querySelector(".filter-menu")!,
}));

// Values from the address. A photo that has one may arrive later, because it is private.
const wantedValues = new Map(filters.map((filter) => [filter, params.get(filter.name)]));

const choicesOf = ({ menu }: Filter) => [...menu.children] as HTMLButtonElement[];
const pressedChoice = (filter: Filter) => choicesOf(filter).find((choice) => choice.getAttribute("aria-pressed") === "true");
const valueOf = (filter: Filter) => pressedChoice(filter)!.value;

const select = (filter: Filter, value: string | null | undefined) => {
  const choices = choicesOf(filter);
  const picked = choices.find((choice) => choice.value === value);
  if (!picked) return;
  for (const choice of choices) choice.setAttribute("aria-pressed", String(choice === picked));
  filter.button.firstElementChild!.textContent = picked.textContent;
};

const countText = (visible: number, total: number) => (visible === total ? `${total} photos` : `${visible} of ${total} photos`);

// GitHub sees the address, but must not see the places and years that only private photos have.
const isSecret = (items: HTMLElement[], name: Filter["name"], value: string) => name !== "visibility" && items.every(({ dataset }) => dataset[name] !== value || dataset.visibility === "Private");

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
  if (!pressedChoice(filter)) select(filter, "");
  // With one choice there is nothing to choose.
  filter.element.hidden = kept.length + added.length < 2;
};

const update = () => {
  for (const filter of filters) {
    updateChoices(filter);
    select(filter, wantedValues.get(filter));
  }
  applyFilters();
};

for (const filter of filters) setUpFilter(filter);
gallery.addEventListener("photoschange", update);
update();

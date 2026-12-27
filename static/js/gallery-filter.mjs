import { animateListChange } from "./motion.mjs";
import { setUpMenu } from "./popover-menu.mjs";

const root = document.documentElement;
const count = document.querySelector(".gallery-count");
const gallery = document.querySelector(".gallery");
const SAVED = "photo-filters";
const filters = [...document.querySelectorAll(".filter")].map((element) => ({
  element,
  name: element.dataset.filter,
  button: element.querySelector(".filter-button"),
  menu: element.querySelector(".filter-menu"),
}));

// From the address or the last visit, see photography.html. A photo that has one may arrive later, because it is private.
const wantedValues = new Map(filters.map((filter) => [filter, window.wantedFilters?.[filter.name]]));

const choicesOf = ({ menu }) => [...menu.children];
const pressedChoice = (filter) => choicesOf(filter).find((choice) => choice.getAttribute("aria-pressed") === "true");
const valueOf = (filter) => pressedChoice(filter).value;

const select = (filter, value) => {
  const choices = choicesOf(filter);
  const picked = choices.find((choice) => choice.value === value);
  if (!picked) return;
  for (const choice of choices) choice.setAttribute("aria-pressed", String(choice === picked));
  filter.button.firstElementChild.textContent = picked.textContent;
};

const countText = (visible, total) => (visible === total ? `${total} photos` : `${visible} of ${total} photos`);

// GitHub sees the address, but must not see the places and years that only private photos have.
const isSecret = (items, name, value) => name !== "visibility" && items.every(({ dataset }) => dataset[name] !== value || dataset.visibility === "Private");

const applyFilters = () => {
  const items = [...gallery.children];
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

const saveFilters = () => {
  const values = Object.fromEntries(filters.map((filter) => [filter.name, valueOf(filter)]).filter(([, value]) => value));
  try {
    if (Object.keys(values).length) localStorage.setItem(SAVED, JSON.stringify({ address: location.search, values }));
    else localStorage.removeItem(SAVED);
  } catch {}
};

const setUpFilter = (filter) => {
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
    const choice = event.target.closest("button");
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
const compareChoices = ({ name }) => (a, b) => (name === "year" ? b.value - a.value : a.value.localeCompare(b.value, "en"));

const createChoice = (filter, value) => {
  const choice = choicesOf(filter)[0].cloneNode();
  choice.value = value;
  choice.textContent = value;
  choice.setAttribute("aria-pressed", "false");
  return choice;
};

// Private photos can add choices, and take them away again.
const updateChoices = (filter) => {
  const [all, ...choices] = choicesOf(filter);
  const values = new Set([...gallery.children].map((item) => item.dataset[filter.name]));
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

const hasSavedKey = () => {
  try {
    return localStorage.getItem("private-photos") !== null;
  } catch {
    return false;
  }
};

for (const filter of filters) setUpFilter(filter);
gallery.addEventListener("photoschange", () => {
  update();
  if (hasSavedKey()) return;
  // Without a key, nothing about the private photos stays.
  wantedValues.clear();
  saveFilters();
});
update();

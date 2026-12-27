import { animateListChange } from "./motion.mjs";
import { setUpMenu } from "./popover-menu.mjs";

const root = document.documentElement;
const count = document.querySelector(".gallery-count");
const gallery = document.querySelector(".gallery");
const params = new URLSearchParams(location.search);
const filters = [...document.querySelectorAll(".filter")].map((element) => ({
  element,
  name: element.dataset.filter,
  button: element.querySelector(".filter-button"),
  menu: element.querySelector(".filter-menu"),
}));

// Values from the address that no public photo has. A private one might.
const unknownValues = new Map();

const choicesOf = ({ menu }) => [...menu.children];
const valueOf = (filter) => choicesOf(filter).find((choice) => choice.getAttribute("aria-pressed") === "true").value;

const select = (filter, value) => {
  const choices = choicesOf(filter);
  const picked = choices.find((choice) => choice.value === value);
  if (!picked) return;
  for (const choice of choices) choice.setAttribute("aria-pressed", String(choice === picked));
  filter.button.firstElementChild.textContent = picked.textContent;
};

const countText = (visible, total) => (visible === total ? `${total} photos` : `Showing ${visible} of ${total} photos`);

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
    unknownValues.delete(filter);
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
const compareChoices = ({ name }) => (a, b) => (name === "year" ? b.value - a.value : a.value.localeCompare(b.value, "en"));

const addMissingChoices = (filter) => {
  const [all, ...choices] = choicesOf(filter);
  const values = new Set([...gallery.children].map((item) => item.dataset[filter.name]));
  for (const { value } of choices) values.delete(value);
  const added = [...values].map((value) => {
    const choice = all.cloneNode();
    choice.value = value;
    choice.textContent = value;
    choice.setAttribute("aria-pressed", "false");
    return choice;
  });
  filter.menu.append(...[...choices, ...added].sort(compareChoices(filter)));
  // With one choice there is nothing to choose.
  filter.element.hidden = filter.menu.children.length <= 2;
};

// Private photos were added.
gallery.addEventListener("photoschange", () => {
  for (const filter of filters) {
    addMissingChoices(filter);
    select(filter, unknownValues.get(filter));
  }
  applyFilters();
});

for (const filter of filters) {
  setUpFilter(filter);
  const value = params.get(filter.name);
  select(filter, value);
  if (value && valueOf(filter) !== value) unknownValues.set(filter, value);
}
applyFilters();

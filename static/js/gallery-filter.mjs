import { animateListChange } from "./motion.mjs";
import { setUpMenu } from "./popover-menu.mjs";

const root = document.documentElement;
const count = document.querySelector(".gallery-count");
const gallery = document.querySelector(".gallery");
const items = [...gallery.children];
const filters = [...document.querySelectorAll(".filter")].map((element) => ({
  element,
  name: element.dataset.filter,
  button: element.querySelector(".filter-button"),
  menu: element.querySelector(".filter-menu"),
  choices: [...element.querySelectorAll("[value]")],
}));

const valueOf = ({ choices }) => choices.find((choice) => choice.getAttribute("aria-pressed") === "true").value;

const select = ({ button, choices }, value) => {
  const picked = choices.find((choice) => choice.value === value);
  if (!picked) return;
  for (const choice of choices) choice.setAttribute("aria-pressed", String(choice === picked));
  button.firstElementChild.textContent = picked.textContent;
};

const countText = (visible, total) => (visible === total ? `${total} photos` : `Showing ${visible} of ${total} photos`);

const applyFilters = () => {
  const params = new URLSearchParams(location.search);
  for (const filter of filters) {
    if (valueOf(filter)) params.set(filter.name, valueOf(filter));
    else params.delete(filter.name);
  }

  for (const item of items) {
    item.hidden = filters.some((filter) => valueOf(filter) && item.dataset[filter.name] !== valueOf(filter));
  }

  const visible = items.filter((item) => !item.hidden).length;
  count.textContent = countText(visible, items.length);
  const query = params.toString();
  history.replaceState(null, "", location.pathname + (query ? `?${query}` : "") + location.hash);
};

const setUpFilter = (filter) => {
  // Absolute, so the menu scrolls along with its button: from the page in the top layer, otherwise from the filter.
  const closeMenu = setUpMenu(filter.button, filter.menu, ({ bottom, left }, inTopLayer) => {
    const origin = (inTopLayer ? root : filter.element).getBoundingClientRect();
    return { position: "absolute", insetBlockStart: `${bottom - origin.top}px`, insetInlineStart: `${left - origin.left}px` };
  });
  for (const choice of filter.choices) {
    choice.addEventListener("click", (event) => {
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
  }
};

const params = new URLSearchParams(location.search);
for (const filter of filters) {
  setUpFilter(filter);
  select(filter, params.get(filter.name));
}
applyFilters();

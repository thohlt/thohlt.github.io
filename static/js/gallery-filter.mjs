import { animateListChange } from "./motion.mjs";

const filter = document.querySelector(".gallery-filter");
const selects = [...filter.querySelectorAll("select")];
const count = filter.querySelector(".gallery-count");
const gallery = document.querySelector(".gallery");
const items = [...gallery.children];

const restoreFromUrl = () => {
  const params = new URLSearchParams(location.search);
  for (const select of selects) {
    const value = params.get(select.name);
    if ([...select.options].some((option) => option.value === value)) select.value = value;
  }
};

const countText = (visible, total) => (visible === total ? `${total} photos` : `Showing ${visible} of ${total} photos`);

const applyFilter = () => {
  const params = new URLSearchParams(location.search);
  for (const select of selects) {
    if (select.value) params.set(select.name, select.value);
    else params.delete(select.name);
  }

  const country = params.get("country");
  const year = params.get("year");
  for (const item of items) {
    item.hidden = Boolean((country && item.dataset.country !== country) || (year && item.dataset.year !== year));
  }

  const visible = items.filter((item) => !item.hidden).length;
  count.textContent = countText(visible, items.length);
  const query = params.toString();
  history.replaceState(null, "", location.pathname + (query ? `?${query}` : "") + location.hash);
};

restoreFromUrl();
filter.addEventListener("change", () => animateListChange(gallery, applyFilter));
applyFilter();

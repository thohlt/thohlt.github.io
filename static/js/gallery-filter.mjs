const filter = document.querySelector(".gallery-filter");
const selects = [...filter.querySelectorAll("select")];
const count = filter.querySelector(".gallery-count");
const items = [...document.querySelector(".gallery").children];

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
  history.replaceState(null, "", location.pathname + (params.size ? `?${params}` : "") + location.hash);
};

// Photos in view slide to their new places (see base/_view-transitions.scss).
// Only the photos in view get a view-transition-name, and only while it runs:
// names on every photo would make every page transition capture them all.
const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");

const isInView = (item) => {
  const { top, bottom } = item.getBoundingClientRect();
  return !item.hidden && bottom > 0 && top < innerHeight;
};

const nameItemsInView = () => {
  for (const item of items.filter(isInView)) item.style.viewTransitionName = `photo-${item.firstElementChild.id}`;
};

const animateFilter = () => {
  if (!document.startViewTransition || reducedMotion.matches) {
    applyFilter();
    return;
  }
  const root = document.documentElement;
  root.dataset.transition = "gallery";
  nameItemsInView();
  const transition = document.startViewTransition(() => {
    applyFilter();
    nameItemsInView();
  });
  transition.finished.finally(() => {
    delete root.dataset.transition;
    for (const item of items) item.removeAttribute("style");
  });
};

restoreFromUrl();
filter.addEventListener("change", animateFilter);
filter.addEventListener("submit", (event) => event.preventDefault());
applyFilter();

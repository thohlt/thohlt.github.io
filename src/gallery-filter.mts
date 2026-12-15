import { childrenOf, required, requiredAll } from "./dom.mts";

const filter = required(".gallery-filter", HTMLFormElement);
const selects = requiredAll("select", HTMLSelectElement, filter);
const count = required(".gallery-count", HTMLElement, filter);
const items = childrenOf(required(".gallery", HTMLElement), HTMLElement);

const restoreFromUrl = () => {
  const params = new URLSearchParams(location.search);
  for (const select of selects) {
    const value = params.get(select.name);
    if (value !== null && [...select.options].some((option) => option.value === value)) select.value = value;
  }
};

const countText = (visible: number, total: number) =>
  visible === total ? `${total} photos` : `Showing ${visible} of ${total} photos`;

const applyFilter = () => {
  const params = new URLSearchParams(location.search);
  for (const select of selects) {
    if (select.value) params.set(select.name, select.value);
    else params.delete(select.name);
  }

  const country = params.get("country");
  const year = params.get("year");
  for (const item of items) {
    item.hidden = Boolean((country && item.dataset["country"] !== country) || (year && item.dataset["year"] !== year));
  }

  const visible = items.filter((item) => !item.hidden).length;
  count.textContent = countText(visible, items.length);
  history.replaceState(null, "", location.pathname + (params.size ? `?${params}` : "") + location.hash);
};

restoreFromUrl();
filter.addEventListener("change", applyFilter);
filter.addEventListener("submit", (event) => event.preventDefault());
applyFilter();

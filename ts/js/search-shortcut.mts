import { find } from "./elements.mjs";

const searchLink = find(HTMLAnchorElement, '[aria-keyshortcuts="/"]');

const isTyping = ({ target }: Event): boolean => target instanceof Element && target.closest("input, textarea, select, [contenteditable]") !== null;
const hasModifier = (event: KeyboardEvent): boolean => event.ctrlKey || event.metaKey || event.altKey;

addEventListener("keydown", (event) => {
  if (event.key !== "/" || hasModifier(event) || event.defaultPrevented || isTyping(event)) return;
  event.preventDefault();

  const searchInput = document.getElementById("search-input");
  if (searchInput) searchInput.focus();
  else location.assign(searchLink.href);
});

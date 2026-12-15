import { eventElement, required } from "./dom.mts";

const searchLink = required('[aria-keyshortcuts="/"]', HTMLAnchorElement);

const isTyping = (target: Element | null) => Boolean(target?.closest("input, textarea, select, [contenteditable]"));
const hasModifier = (event: KeyboardEvent) => event.ctrlKey || event.metaKey || event.altKey;

addEventListener("keydown", (event) => {
  if (event.key !== "/" || hasModifier(event) || event.defaultPrevented || isTyping(eventElement(event))) return;
  event.preventDefault();

  const searchInput = document.getElementById("search-input");
  if (searchInput) searchInput.focus();
  else location.assign(searchLink.href);
});

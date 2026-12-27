const searchLink = document.querySelector<HTMLAnchorElement>('[aria-keyshortcuts="/"]')!;

const isTyping = (target: Element) => target.closest("input, textarea, select, [contenteditable]");
const hasModifier = (event: KeyboardEvent) => event.ctrlKey || event.metaKey || event.altKey;

addEventListener("keydown", (event) => {
  if (event.key !== "/" || hasModifier(event) || event.defaultPrevented || isTyping(event.target as Element)) return;
  event.preventDefault();

  const searchInput = document.getElementById("search-input");
  if (searchInput) searchInput.focus();
  else location.assign(searchLink.href);
});

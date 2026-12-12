const searchLink = document.querySelector('[aria-keyshortcuts="/"]');

const isTyping = (target) => target.closest("input, textarea, select, [contenteditable]");
const hasModifier = (event) => event.ctrlKey || event.metaKey || event.altKey;

addEventListener("keydown", (event) => {
  if (event.key !== "/" || hasModifier(event) || event.defaultPrevented || isTyping(event.target)) return;
  event.preventDefault();

  const searchInput = document.getElementById("search-input");
  if (searchInput) searchInput.focus();
  else location.assign(searchLink.href);
});

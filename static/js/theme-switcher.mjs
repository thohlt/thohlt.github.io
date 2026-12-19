const STORAGE_KEY = "theme";
const DEFAULT_THEME = "system";

const root = document.documentElement;
const button = document.querySelector(".theme-button");
const menu = document.getElementById("theme-menu");
const choices = [...menu.querySelectorAll("[data-theme-choice]")];
const hasPopover = "popover" in HTMLElement.prototype;
const themeColorMetas = document.querySelectorAll('meta[name="theme-color"]');

const savedTheme = () => root.dataset.theme ?? DEFAULT_THEME;

const saveTheme = (theme) => {
  try {
    if (theme === DEFAULT_THEME) localStorage.removeItem(STORAGE_KEY);
    else localStorage.setItem(STORAGE_KEY, theme);
  } catch {}
};

const capitalize = (text) => text[0].toUpperCase() + text.slice(1);

const browserColorMedia = (theme, scheme) => {
  if (theme === DEFAULT_THEME) return `(prefers-color-scheme: ${scheme})`;
  return theme === scheme ? "all" : "not all";
};

const applyTheme = (theme) => {
  if (theme === DEFAULT_THEME) delete root.dataset.theme;
  else root.dataset.theme = theme;

  for (const choice of choices) choice.setAttribute("aria-pressed", String(choice.dataset.themeChoice === theme));
  button.title = `Theme: ${capitalize(theme)}`;
  button.setAttribute("aria-label", button.title);
  for (const meta of themeColorMetas) meta.media = browserColorMedia(theme, meta.dataset.scheme);
};

const chooseTheme = (theme) => {
  saveTheme(theme);
  applyTheme(theme);
  if (hasPopover) menu.hidePopover();
  else toggleMenu(false);
  button.focus();
};

const focusPressedChoice = () => menu.querySelector('[aria-pressed="true"]')?.focus();

const moveFocusWithArrows = (event) => {
  const step = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[event.key];
  if (!step) return;
  event.preventDefault();
  choices[(choices.indexOf(document.activeElement) + step + choices.length) % choices.length].focus();
};

// Without CSS anchor positioning (Safari before 26), place the menu below the
// button by hand: right edges aligned, like the anchor() insets in the CSS.
const placeBelowButton = () => {
  const { bottom, right } = button.getBoundingClientRect();
  menu.style.insetBlockStart = `${bottom}px`;
  menu.style.insetInlineEnd = `${root.clientWidth - right}px`;
};

// Without the popover API (before Chrome 114, Firefox 125, Safari 17), the
// button toggles data-open, and an outside click or Escape closes the menu.
const toggleMenu = (open = !menu.hasAttribute("data-open")) => {
  if (open) placeBelowButton();
  menu.toggleAttribute("data-open", open);
  button.setAttribute("aria-expanded", String(open));
  if (open) focusPressedChoice();
};

const syncWithOtherTabs = (event) => {
  if (event.key === STORAGE_KEY) applyTheme(event.newValue ?? DEFAULT_THEME);
};

for (const choice of choices) {
  choice.addEventListener("click", () => chooseTheme(choice.dataset.themeChoice));
}
if (hasPopover) {
  if (!CSS.supports("anchor-name: --a")) {
    menu.addEventListener("beforetoggle", (event) => event.newState === "open" && placeBelowButton());
  }
  menu.addEventListener("toggle", (event) => event.newState === "open" && focusPressedChoice());
} else {
  button.setAttribute("aria-expanded", "false");
  button.addEventListener("click", () => toggleMenu());
  document.addEventListener("click", ({ target }) => {
    if (!button.contains(target) && !menu.contains(target)) toggleMenu(false);
  });
  document.addEventListener("keydown", (event) => {
    if (event.key !== "Escape" || !menu.hasAttribute("data-open")) return;
    toggleMenu(false);
    button.focus();
  });
}
menu.addEventListener("keydown", moveFocusWithArrows);
addEventListener("storage", syncWithOtherTabs);

applyTheme(savedTheme());

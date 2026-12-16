const STORAGE_KEY = "theme";
const DEFAULT_THEME = "system";

const root = document.documentElement;
const button = document.querySelector(".theme-button");
const menu = document.getElementById("theme-menu");
const choices = [...menu.querySelectorAll("[data-theme-choice]")];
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

  for (const choice of choices) choice.ariaPressed = String(choice.dataset.themeChoice === theme);
  button.ariaLabel = button.title = `Theme: ${capitalize(theme)}`;
  for (const meta of themeColorMetas) meta.media = browserColorMedia(theme, meta.dataset.scheme);
};

const chooseTheme = (theme) => {
  saveTheme(theme);
  applyTheme(theme);
  menu.hidePopover();
  button.focus();
};

const focusPressedChoice = (event) => {
  if (event.newState === "open") menu.querySelector('[aria-pressed="true"]')?.focus();
};

const moveFocusWithArrows = (event) => {
  const step = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[event.key];
  if (!step) return;
  event.preventDefault();
  choices.at((choices.indexOf(document.activeElement) + step) % choices.length).focus();
};

// Without CSS anchor positioning (Safari before 26), place the menu below the
// button by hand: right edges aligned, like the anchor() insets in the CSS.
const placeBelowButton = (event) => {
  if (event.newState !== "open") return;
  const { bottom, right } = button.getBoundingClientRect();
  menu.style.insetBlockStart = `${bottom}px`;
  menu.style.insetInlineEnd = `${root.clientWidth - right}px`;
};

const syncWithOtherTabs = (event) => {
  if (event.key === STORAGE_KEY) applyTheme(event.newValue ?? DEFAULT_THEME);
};

for (const choice of choices) {
  choice.addEventListener("click", () => chooseTheme(choice.dataset.themeChoice));
}
if (!CSS.supports("anchor-name: --a")) menu.addEventListener("beforetoggle", placeBelowButton);
menu.addEventListener("toggle", focusPressedChoice);
menu.addEventListener("keydown", moveFocusWithArrows);
addEventListener("storage", syncWithOtherTabs);

applyTheme(savedTheme());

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

// The new theme spreads from the theme button in a circle (see base/_view-transitions.scss).
// Without view transitions, or with reduced motion, it switches at once.
const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");

const revealTheme = (theme) => {
  const { left, top, width, height } = button.getBoundingClientRect();
  const x = left + width / 2;
  const y = top + height / 2;
  root.style.setProperty("--reveal-x", `${x}px`);
  root.style.setProperty("--reveal-y", `${y}px`);
  root.style.setProperty("--reveal-radius", `${Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y))}px`);

  const transition = document.startViewTransition(() => applyTheme(theme));
  transition.finished.finally(() => {
    delete root.dataset.themeTransition;
    for (const property of ["--reveal-x", "--reveal-y", "--reveal-radius"]) root.style.removeProperty(property);
    if (!root.style.length) root.removeAttribute("style");
  });
};

const chooseTheme = (theme) => {
  const changes = theme !== savedTheme();
  saveTheme(theme);
  if (changes && document.startViewTransition && !reducedMotion.matches) {
    root.dataset.themeTransition = ""; // before closing, so the menu closes without fading
    menu.hidePopover();
    revealTheme(theme);
  } else {
    menu.hidePopover();
    applyTheme(theme);
  }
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

const syncWithOtherTabs = (event) => {
  if (event.key === STORAGE_KEY) applyTheme(event.newValue ?? DEFAULT_THEME);
};

for (const choice of choices) {
  choice.addEventListener("click", () => chooseTheme(choice.dataset.themeChoice));
}
menu.addEventListener("toggle", focusPressedChoice);
menu.addEventListener("keydown", moveFocusWithArrows);
addEventListener("storage", syncWithOtherTabs);

applyTheme(savedTheme());

import { setUpMenu } from "./popover-menu.mjs";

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

  for (const choice of choices) choice.setAttribute("aria-pressed", String(choice.dataset.themeChoice === theme));
  button.title = `Theme: ${capitalize(theme)}`;
  button.setAttribute("aria-label", button.title);
  for (const meta of themeColorMetas) meta.media = browserColorMedia(theme, meta.dataset.scheme);
};

// The whole page fades, with the styles of _page-transition.scss.
const withFade = (change) => {
  if (!document.startViewTransition || matchMedia("(prefers-reduced-motion: reduce)").matches) change();
  else document.startViewTransition(change);
};

const chooseTheme = (theme) => {
  saveTheme(theme);
  withFade(() => {
    applyTheme(theme);
    closeMenu();
    button.focus();
  });
};

const closeMenu = setUpMenu(button, menu, ({ bottom, right }) => ({
  insetBlockStart: `${bottom}px`,
  insetInlineEnd: `max(var(--gutter), ${root.clientWidth - right}px)`,
}));

const syncWithOtherTabs = (event) => {
  if (event.key === STORAGE_KEY) applyTheme(event.newValue ?? DEFAULT_THEME);
};

for (const choice of choices) {
  choice.addEventListener("click", () => chooseTheme(choice.dataset.themeChoice));
}
addEventListener("storage", syncWithOtherTabs);

applyTheme(savedTheme());

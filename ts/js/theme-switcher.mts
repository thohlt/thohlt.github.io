import { find, findAll } from "./elements.mjs";
import { setUpMenu } from "./choice-menu.mjs";

const STORAGE_KEY = "theme";
const DEFAULT_THEME = "system";

const root = document.documentElement;
const button = find(HTMLElement, ".theme-button");
const menu = find(HTMLElement, "#theme-menu");
const choices = findAll(HTMLElement, "[data-theme-choice]", menu);
const themeColorMetas = findAll(HTMLMetaElement, 'meta[name="theme-color"]');

const savedTheme = (): string => root.dataset.theme ?? DEFAULT_THEME;

const saveTheme = (theme: string): void => {
  try {
    if (theme === DEFAULT_THEME) localStorage.removeItem(STORAGE_KEY);
    else localStorage.setItem(STORAGE_KEY, theme);
  } catch {}
};

const capitalize = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1);

const browserColorMedia = (theme: string, scheme: string): string => {
  if (theme === DEFAULT_THEME) return `(prefers-color-scheme: ${scheme})`;
  return theme === scheme ? "all" : "not all";
};

const applyTheme = (theme: string): void => {
  if (theme === DEFAULT_THEME) delete root.dataset.theme;
  else root.dataset.theme = theme;

  for (const choice of choices) choice.setAttribute("aria-pressed", String(choice.dataset.themeChoice === theme));
  button.title = `Theme: ${capitalize(theme)}`;
  button.setAttribute("aria-label", button.title);
  for (const meta of themeColorMetas) meta.media = browserColorMedia(theme, meta.dataset.scheme ?? "");
};

// The whole page fades, with the styles of _page-transition.scss.
const withFade = (change: () => void): void => {
  const canFade = "startViewTransition" in document && !matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (!canFade) {
    change();
    return;
  }
  // The browser skips it when the next one starts or the page is hidden. The theme changes anyway.
  document.startViewTransition(change).ready.catch(() => undefined);
};

const chooseTheme = (theme: string): void => {
  saveTheme(theme);
  withFade(() => {
    applyTheme(theme);
    closeMenu();
    button.focus();
  });
};

const closeMenu = setUpMenu(button, menu);

const syncWithOtherTabs = (event: StorageEvent): void => {
  if (event.key === STORAGE_KEY) applyTheme(event.newValue ?? DEFAULT_THEME);
};

for (const choice of choices) {
  choice.addEventListener("click", () => { chooseTheme(choice.dataset.themeChoice ?? DEFAULT_THEME); });
}
addEventListener("storage", syncWithOtherTabs);

applyTheme(savedTheme());

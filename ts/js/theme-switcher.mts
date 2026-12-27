import { setUpMenu } from "./popover-menu.mjs";

type Scheme = "light" | "dark";

const STORAGE_KEY = "theme";
const DEFAULT_THEME = "system";

const root = document.documentElement;
const button = document.querySelector<HTMLElement>(".theme-button")!;
const menu = document.getElementById("theme-menu")!;
const choices = [...menu.querySelectorAll<HTMLElement>("[data-theme-choice]")];
const themeColorMetas = document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]');

const savedTheme = () => root.dataset.theme ?? DEFAULT_THEME;

const saveTheme = (theme: string) => {
  try {
    if (theme === DEFAULT_THEME) localStorage.removeItem(STORAGE_KEY);
    else localStorage.setItem(STORAGE_KEY, theme);
  } catch {}
};

const capitalize = (text: string) => text[0]!.toUpperCase() + text.slice(1);

const browserColorMedia = (theme: string, scheme: Scheme) => {
  if (theme === DEFAULT_THEME) return `(prefers-color-scheme: ${scheme})`;
  return theme === scheme ? "all" : "not all";
};

const applyTheme = (theme: string) => {
  if (theme === DEFAULT_THEME) delete root.dataset.theme;
  else root.dataset.theme = theme;

  for (const choice of choices) choice.setAttribute("aria-pressed", String(choice.dataset.themeChoice === theme));
  button.title = `Theme: ${capitalize(theme)}`;
  button.setAttribute("aria-label", button.title);
  for (const meta of themeColorMetas) meta.media = browserColorMedia(theme, meta.dataset.scheme as Scheme);
};

// The whole page fades, with the styles of _page-transition.scss.
const withFade = (change: () => void) => {
  if (!document.startViewTransition || matchMedia("(prefers-reduced-motion: reduce)").matches) change();
  else document.startViewTransition(change);
};

const chooseTheme = (theme: string) => {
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

const syncWithOtherTabs = (event: StorageEvent) => {
  if (event.key === STORAGE_KEY) applyTheme(event.newValue ?? DEFAULT_THEME);
};

for (const choice of choices) {
  choice.addEventListener("click", () => chooseTheme(choice.dataset.themeChoice!));
}
addEventListener("storage", syncWithOtherTabs);

applyTheme(savedTheme());

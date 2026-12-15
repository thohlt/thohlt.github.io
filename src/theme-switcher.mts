import { required, requiredAll } from "./dom.mts";

const THEMES = ["light", "dark", "system"] as const;
type Theme = (typeof THEMES)[number];
type ColorScheme = Exclude<Theme, "system">;

const STORAGE_KEY = "theme";
const DEFAULT_THEME: Theme = "system";
const ARROW_STEPS: Partial<Record<string, number>> = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 };

const root = document.documentElement;
const button = required(".theme-button", HTMLButtonElement);
const menu = required("#theme-menu", HTMLElement);
const choices = requiredAll("[data-theme-choice]", HTMLButtonElement, menu);
const themeColorMetas = requiredAll('meta[name="theme-color"]', HTMLMetaElement);

const isTheme = (value: unknown): value is Theme => THEMES.includes(value as Theme);
const toTheme = (value: string | null | undefined): Theme => (isTheme(value) ? value : DEFAULT_THEME);

const savedTheme = () => toTheme(root.dataset["theme"]);

const saveTheme = (theme: Theme) => {
  try {
    if (theme === DEFAULT_THEME) localStorage.removeItem(STORAGE_KEY);
    else localStorage.setItem(STORAGE_KEY, theme);
  } catch {}
};

const capitalize = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

const browserColorMedia = (theme: Theme, scheme: ColorScheme) => {
  if (theme === DEFAULT_THEME) return `(prefers-color-scheme: ${scheme})`;
  return theme === scheme ? "all" : "not all";
};

const schemeOf = (meta: HTMLMetaElement): ColorScheme => (meta.dataset["scheme"] === "dark" ? "dark" : "light");

const applyTheme = (theme: Theme) => {
  if (theme === DEFAULT_THEME) delete root.dataset["theme"];
  else root.dataset["theme"] = theme;

  for (const choice of choices) choice.ariaPressed = String(choice.dataset["themeChoice"] === theme);
  button.ariaLabel = button.title = `Theme: ${capitalize(theme)}`;
  for (const meta of themeColorMetas) meta.media = browserColorMedia(theme, schemeOf(meta));
};

const chooseTheme = (theme: Theme) => {
  saveTheme(theme);
  applyTheme(theme);
  menu.hidePopover();
  button.focus();
};

const focusPressedChoice = (event: ToggleEvent) => {
  if (event.newState === "open") choices.find((choice) => choice.ariaPressed === "true")?.focus();
};

const moveFocusWithArrows = (event: KeyboardEvent) => {
  const step = ARROW_STEPS[event.key];
  if (!step) return;
  event.preventDefault();
  const current = choices.findIndex((choice) => choice === document.activeElement);
  choices.at((current + step) % choices.length)?.focus();
};

const syncWithOtherTabs = (event: StorageEvent) => {
  if (event.key === STORAGE_KEY) applyTheme(toTheme(event.newValue));
};

for (const choice of choices) {
  choice.addEventListener("click", () => chooseTheme(toTheme(choice.dataset["themeChoice"])));
}
menu.addEventListener("toggle", focusPressedChoice);
menu.addEventListener("keydown", moveFocusWithArrows);
addEventListener("storage", syncWithOtherTabs);

applyTheme(savedTheme());

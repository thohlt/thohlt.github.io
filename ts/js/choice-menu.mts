import { findAll } from "./elements.mjs";

const STEPS: Record<string, number> = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 };

// Makes a button open a menu of choices, and returns how to close it.
export const setUpMenu = (button: HTMLElement, menu: HTMLElement): (() => void) => {
  const focusPressedChoice = (): void => { findAll(HTMLElement, '[aria-pressed="true"]', menu)[0]?.focus(); };

  const toggle = (open: boolean): void => {
    menu.hidden = !open;
    button.setAttribute("aria-expanded", String(open));
    if (open) focusPressedChoice();
  };
  const close = (): void => { toggle(false); };

  const moveFocusWithArrows = (event: KeyboardEvent): void => {
    const step = STEPS[event.key];
    if (step === undefined) return;
    event.preventDefault();
    const choices = [...menu.querySelectorAll("button")];
    const focused = choices.findIndex((choice) => choice === document.activeElement);
    choices.at((focused + step) % choices.length)?.focus();
  };

  const closeFromOutside = ({ target }: Event): void => {
    const isInside = target instanceof Node && (button.contains(target) || menu.contains(target));
    if (menu.hidden === false && !isInside) close();
  };

  menu.addEventListener("keydown", moveFocusWithArrows);
  button.addEventListener("click", (event) => {
    // Tells inline/photos-gallery.ts that this script has taken over.
    event.preventDefault();
    toggle(menu.hidden === true);
  });
  // Not click, which iPhones only send for what can be clicked. Scrolling sends neither.
  document.addEventListener("pointerup", closeFromOutside);
  document.addEventListener("keydown", ({ key }) => {
    if (key !== "Escape" || menu.hidden !== false) return;
    close();
    button.focus();
  });
  // Opened before this script ran.
  if (menu.hidden === false && !menu.contains(document.activeElement)) focusPressedChoice();
  return close;
};

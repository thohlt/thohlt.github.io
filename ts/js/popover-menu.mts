type Insets = Partial<Pick<CSSStyleDeclaration, "position" | "insetBlockStart" | "insetInlineStart" | "insetInlineEnd">>;

const hasPopover = "popover" in HTMLElement.prototype;
// Safari 26.0 can hold an animation back for seconds, and the menu would stay invisible.
const LATEST_END = 300;

// Makes a button open a menu of choices, and returns how to close it.
// `insetsFor` places the menu in browsers without CSS anchor positioning (Safari before 26).
export const setUpMenu = (button: HTMLElement, menu: HTMLElement, insetsFor: (button: DOMRect, inTopLayer: boolean) => Insets) => {
  const focusPressedChoice = () => menu.querySelector<HTMLElement>('[aria-pressed="true"]')?.focus();
  const place = (inTopLayer: boolean) => Object.assign(menu.style, insetsFor(button.getBoundingClientRect(), inTopLayer));

  // Without the popover API (before Chrome 114, Firefox 125, Safari 17).
  const toggle = (open: boolean) => {
    if (open) place(false);
    menu.toggleAttribute("data-open", open);
    button.toggleAttribute("data-active", open);
    button.setAttribute("aria-expanded", String(open));
    if (open) focusPressedChoice();
  };

  const moveFocusWithArrows = (event: KeyboardEvent) => {
    const step = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[event.key];
    if (!step) return;
    event.preventDefault();
    const choices = [...menu.querySelectorAll("button")];
    choices[(choices.indexOf(document.activeElement as HTMLButtonElement) + step + choices.length) % choices.length]!.focus();
  };

  menu.addEventListener("keydown", moveFocusWithArrows);

  if (hasPopover) {
    const needsPlacing = !CSS.supports("anchor-name: --a");
    const endOpening = () => {
      // Not finish(), which Safari 26.0 ignores then.
      if (menu.matches(":popover-open")) menu.getAnimations().forEach((animation) => animation.cancel());
    };
    const follow = (open: boolean) => {
      if (needsPlacing) place(open);
      menu.toggleAttribute("data-closing", !open);
      button.toggleAttribute("data-active", open);
      if (open) setTimeout(endOpening, LATEST_END);
    };
    menu.addEventListener("beforetoggle", ({ newState }) => follow(newState === "open"));
    menu.addEventListener("animationend", () => menu.removeAttribute("data-closing"));
    menu.addEventListener("toggle", ({ newState }) => newState === "open" && focusPressedChoice());
    // Opened before this module ran.
    if (menu.matches(":popover-open")) {
      follow(true);
      if (!menu.contains(document.activeElement)) focusPressedChoice();
    }
    return () => menu.hidePopover();
  }

  toggle(false);
  button.addEventListener("click", () => toggle(!menu.hasAttribute("data-open")));
  document.addEventListener("click", ({ target }) => {
    if (!button.contains(target as Node) && !menu.contains(target as Node)) toggle(false);
  });
  document.addEventListener("keydown", (event) => {
    if (event.key !== "Escape" || !menu.hasAttribute("data-open")) return;
    toggle(false);
    button.focus();
  });
  return () => toggle(false);
};

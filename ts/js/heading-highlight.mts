import { findAround } from "./elements.mjs";

const targetOf = (link: HTMLAnchorElement): HTMLElement | null => document.getElementById(decodeURIComponent(link.hash.slice(1)));

// getAnimations() leaves out finished animations, so restart it through the style.
const replayAnimation = (element: HTMLElement): void => {
  element.style.animation = "none";
  element.getBoundingClientRect(); // Applies "none" before it is removed again.
  element.style.animation = "";
};

document.addEventListener("click", (event) => {
  const link = findAround(HTMLAnchorElement, event, 'a[href^="#"]');
  if (link?.hash !== location.hash) return;
  const target = targetOf(link);
  if (target) replayAnimation(target);
});

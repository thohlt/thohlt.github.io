import { eventElement } from "./dom.mts";

const targetOf = (link: HTMLAnchorElement) => document.getElementById(decodeURIComponent(link.hash.slice(1)));

const replayAnimations = (element: Element) => {
  for (const animation of element.getAnimations()) {
    animation.cancel();
    animation.play();
  }
};

document.addEventListener("click", (event) => {
  const link = eventElement(event)?.closest<HTMLAnchorElement>('a[href^="#"]');
  if (!link || link.hash !== location.hash) return;
  const target = targetOf(link);
  if (target) replayAnimations(target);
});

const targetOf = (link: HTMLAnchorElement) => document.getElementById(decodeURIComponent(link.hash.slice(1)));

// getAnimations() leaves out finished animations, so restart it through the style.
const replayAnimation = (element: HTMLElement) => {
  element.style.animation = "none";
  element.getBoundingClientRect(); // Applies "none" before it is removed again.
  element.style.animation = "";
};

document.addEventListener("click", (event) => {
  const link = (event.target as Element).closest<HTMLAnchorElement>('a[href^="#"]');
  if (!link || link.hash !== location.hash) return;
  const target = targetOf(link);
  if (target) replayAnimation(target);
});

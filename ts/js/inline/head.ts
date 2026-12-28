document.documentElement.dataset.js = "";
try {
  const theme = localStorage.getItem("theme");
  if (theme === "light" || theme === "dark") document.documentElement.dataset.theme = theme;
} catch {}
// Chrome prepares linked pages in the background, where the drawings would play unseen.
if (document.prerendering === true) {
  document.documentElement.dataset.prerendering = "";
  document.addEventListener("prerenderingchange", () => { delete document.documentElement.dataset.prerendering; }, { once: true });
}
// Browsers may skip the fade to the next page, as Firefox often does, and would report that as an error.
addEventListener("pageswap", ({ viewTransition }) => { viewTransition?.ready.catch(() => undefined); });
// Installed, the site has a window of its own. A page can move there from the browser and back without loading again.
const installedStyles = document.querySelector("#installed-styles");
if (installedStyles instanceof HTMLLinkElement) {
  const appWindow = matchMedia(installedStyles.media);
  const followWindow = (): void => { document.documentElement.toggleAttribute("data-app", appWindow.matches); };
  followWindow();
  appWindow.addEventListener("change", followWindow);
}

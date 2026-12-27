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
// Installed, the site has a window of its own. app.mts follows changes.
const installedStyles = document.querySelector("#installed-styles");
if (installedStyles instanceof HTMLLinkElement && matchMedia(installedStyles.media).matches) document.documentElement.dataset.app = "";
// Tells the styles whether the way led from a tab to a page below it, or back.
addEventListener("pagereveal", ({ viewTransition }) => {
  if (!viewTransition || !("app" in document.documentElement.dataset) || !("navigation" in window)) return;
  const previous = window.navigation.activation?.from?.url ?? "";
  if (previous === "") return;
  const isTab = (path: string): boolean => [...document.querySelectorAll(".tabs a")].some((tab) => tab.getAttribute("href") === path);
  const [cameFromTab, isOnTab] = [isTab(new URL(previous).pathname), isTab(location.pathname)];
  if (cameFromTab !== isOnTab) viewTransition.types.add(isOnTab ? "back" : "deeper");
});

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

if (/^#\d+$/.test(location.hash)) {
  document.documentElement.dataset.openingPhoto = "";
  // Uncover the page if lightbox.mts did not run.
  addEventListener("load", () => {
    if (!document.getElementById("lightbox")?.hasAttribute("data-ready")) delete document.documentElement.dataset.openingPhoto;
  });
}
// Ask for the list of private photos now, so it is there when private-photos.mts runs.
try {
  if (localStorage.getItem("private-photos")) {
    window.privateIndex = fetch("/photography/private/index.json", { cache: "no-cache" });
    window.privateIndex.catch(() => {});
  }
} catch {}

const keepCopies = async (): Promise<void> => {
  const { serviceWorker } = navigator;
  try {
    await serviceWorker.register("/sw.js");
    const { active } = await serviceWorker.ready;
    if ("app" in document.documentElement.dataset) active?.postMessage("keep site");
    if (serviceWorker.controller) return;
    // The first page loaded without the worker, so it names its files afterwards.
    const files = performance.getEntriesByType("resource").map(({ name }) => name);
    active?.postMessage([location.href, ...files]);
  } catch {}
};

// After everything else, so it never slows down the first visit.
if ("serviceWorker" in navigator) addEventListener("load", () => { void keepCopies(); });

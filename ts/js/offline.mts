const { serviceWorker } = navigator;

const keepCopies = async () => {
  try {
    await serviceWorker.register("/sw.js");
    if (serviceWorker.controller) return;
    // The first page loaded without the worker, so it names its files afterwards.
    const { active } = await serviceWorker.ready;
    const files = performance.getEntriesByType("resource").map(({ name }) => name);
    active!.postMessage([location.href, ...files]);
  } catch {}
};

// After everything else, so it never slows down the first visit.
if (serviceWorker) addEventListener("load", keepCopies);

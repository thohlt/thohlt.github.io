// An older worker looks for the pages of this version at their old addresses.
const newestWorker = async (registration: ServiceWorkerRegistration): Promise<ServiceWorker | null> => {
  // Fails without a connection.
  await registration.update().catch(() => undefined);
  const next = registration.installing ?? registration.waiting;
  if (next) {
    await new Promise<void>((resolve) => {
      next.addEventListener("statechange", () => { if (next.state === "activated" || next.state === "redundant") resolve(); });
    });
  }
  return registration.active;
};

const keepCopies = async (): Promise<void> => {
  const { serviceWorker } = navigator;
  try {
    await serviceWorker.register("/sw.js");
    const registration = await serviceWorker.ready;
    const { active } = registration;
    if ("app" in document.documentElement.dataset) (await newestWorker(registration))?.postMessage("keep site");
    if (serviceWorker.controller) return;
    // The first page loaded without the worker, so it names its files afterwards.
    const files = performance.getEntriesByType("resource").map(({ name }) => name);
    active?.postMessage([location.href, ...files]);
  } catch {}
};

// After everything else, so it never slows down the first visit.
if ("serviceWorker" in navigator) addEventListener("load", () => { void keepCopies(); });

type Strategy = (event: FetchEvent, key: string) => Promise<Response>;

declare const self: ServiceWorkerGlobalScope;

// Pages always come from the network when there is one, so visitors never see an outdated page.
const CACHE = "site-1";
const MAX_FILES = 150;
const MAX_BYTES = 200_000;

// Pages lose their query, so no search term is ever stored.
const keyOf = ({ pathname, search }: URL): string => (pathname.endsWith("/") ? pathname : pathname + search);

const stored = (key: string): Promise<Response | undefined> => caches.match(key).catch(() => undefined);

const store = async (key: string, response: Response): Promise<void> => {
  const content = await response.blob();
  if (content.size > MAX_BYTES) return;
  // A new response, because the original one remembers its address with the query.
  const copy = new Response(content, response);
  const cache = await caches.open(CACHE);
  // Safari otherwise leaves a renewed file among the oldest.
  await cache.delete(key);
  await cache.put(key, copy);
  const oldestFirst = await cache.keys();
  await Promise.all(oldestFirst.slice(0, -MAX_FILES).map((request) => cache.delete(request)));
};

const load = async (event: FetchEvent | ExtendableMessageEvent, request: Request, key: string): Promise<Response> => {
  const preloaded: unknown = "preloadResponse" in event ? await event.preloadResponse : undefined;
  const response = preloaded instanceof Response ? preloaded : await fetch(request);
  // Firefox does not reject a failed preload, but returns this.
  if (response.type === "error") throw new TypeError("The page could not be loaded");
  if (response.ok) event.waitUntil(store(key, response.clone()).catch(() => undefined));
  return response;
};

const networkFirst: Strategy = async (event, key) => {
  try {
    return await load(event, event.request, key);
  } catch (error) {
    const copy = await stored(key);
    if (copy) return copy;
    throw error;
  }
};

const cacheThenUpdate: Strategy = async (event, key) => {
  const update = load(event, event.request, key);
  event.waitUntil(update.catch(() => undefined));
  return (await stored(key)) ?? update;
};

const strategyFor = ({ origin, pathname, searchParams }: URL): Strategy | null => {
  if (origin !== location.origin) return null;
  if (pathname.endsWith("/")) return networkFirst;
  // Also updated, because GitHub answers an old hash with the new file.
  if (searchParams.has("h")) return cacheThenUpdate;
  if (pathname.startsWith("/js/")) return networkFirst;
  if (/^\/(fonts|processed_images|blog)\//u.test(pathname)) return cacheThenUpdate;
  return null;
};

self.addEventListener("install", () => { void self.skipWaiting(); });

self.addEventListener("activate", (event) => {
  const enablePreload = "navigationPreload" in self.registration ? self.registration.navigationPreload.enable() : undefined;
  const deleteOldCaches = caches.keys().then((names) => Promise.all(names.filter((name) => name !== CACHE).map((name) => caches.delete(name))));
  event.waitUntil(Promise.all([enablePreload, deleteOldCaches]));
});

self.addEventListener("fetch", (event) => {
  if (event.request.method !== "GET") return;
  const url = new URL(event.request.url);
  const strategy = strategyFor(url);
  if (strategy) event.respondWith(strategy(event, keyOf(url)));
});

self.addEventListener("message", (event) => {
  const addresses: unknown = event.data;
  if (!Array.isArray(addresses)) return;
  const urls = addresses.map((address) => new URL(String(address))).filter(strategyFor);
  event.waitUntil(Promise.all(urls.map((url) => load(event, new Request(url), keyOf(url)).catch(() => undefined))));
});

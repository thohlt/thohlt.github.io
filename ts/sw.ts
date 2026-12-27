type Strategy = (event: FetchEvent, key: string) => Promise<Response>;

declare const self: ServiceWorkerGlobalScope;

// Pages always come from the network when there is one, so visitors never see an outdated page.
const CACHE = "site-1";
// Without a limit: the page for when there is no connection, and in the installed app the whole site with its version.
const KEPT = "kept-1";
// Exists while the visitor wants all photos on the device. offline-photos.mts has the name, too.
const PHOTOS = "photos-1";
const NEWEST_FIRST = [CACHE, KEPT, PHOTOS];
const OFFLINE_PAGE = "/offline/";
const GALLERY = "/photos/";
// Its address until December 2026. Also answered here, so old links and shortcuts work without a connection.
const OLD_GALLERY = "/photography/";
const VERSION = "/version.txt";
const PARALLEL_DOWNLOADS = 4;
const MAX_FILES = 150;
const MAX_BYTES = 200_000;
const SLOW_MS = 3000;

// Pages lose their query, so no search term is ever stored.
const keyOf = ({ pathname, search }: URL): string => (pathname.endsWith("/") ? pathname : pathname + search);

const stored = async (key: string): Promise<Response | undefined> => {
  for (const cacheName of NEWEST_FIRST) {
    const copy = await caches.match(key, { cacheName }).catch(() => undefined);
    if (copy) return copy;
  }
  return undefined;
};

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

const isKept = async (): Promise<boolean> => await caches.match(VERSION, { cacheName: KEPT }) !== undefined;

const pause = (duration: number): Promise<void> => new Promise((resolve) => { setTimeout(resolve, duration); });

const networkFirst: Strategy = async (event, key) => {
  const answer = load(event, event.request, key);
  event.waitUntil(answer.catch(() => undefined));
  // Only the app does not wait: its copies are renewed.
  const copyOrAnswer = async (): Promise<Response> => {
    await pause(SLOW_MS);
    return (await isKept() ? await stored(key) : undefined) ?? answer;
  };
  try {
    return await Promise.race([answer, copyOrAnswer()]);
  } catch (error) {
    const copy = await stored(key) ?? (event.request.mode === "navigate" ? await stored(OFFLINE_PAGE) : undefined);
    if (copy) return copy;
    throw error;
  }
};

const cacheThenUpdate: Strategy = async (event, key) => {
  const update = load(event, event.request, key);
  event.waitUntil(update.catch(() => undefined));
  return (await stored(key)) ?? update;
};

// A page like templates/internal/alias.html, because Safari 15.4 loses the part after the # in a redirect from here.
const toGallery: Strategy = () => Promise.resolve(new Response(
  `<!doctype html><title>This page has moved</title><script>location.replace("${GALLERY}" + location.search + location.hash);</script>`,
  { headers: { "content-type": "text/html; charset=utf-8" } },
));

const networkOnly: Strategy = (event) => fetch(event.request);

const pathsIn = async (cache: Cache): Promise<string[]> => (await cache.keys()).map(({ url }) => keyOf(new URL(url)));

// The name of a photo is part of the address of each of its sizes.
const otherSize = async (path: string): Promise<Response | undefined> => {
  const [name] = /\/[^/.]+\.(?=[^/]*$)/u.exec(path) ?? [];
  if (name === undefined) return undefined;
  for (const cacheName of [PHOTOS, KEPT, CACHE]) {
    if (!await caches.has(cacheName)) continue;
    const cache = await caches.open(cacheName);
    const other = (await pathsIn(cache)).find((candidate) => candidate.includes(name));
    if (other !== undefined) return cache.match(other);
  }
  return undefined;
};

const orOtherSize = (strategy: Strategy): Strategy => async (event, key) => {
  try {
    return await strategy(event, key);
  } catch (error) {
    const copy = await otherSize(key);
    if (copy) return copy;
    throw error;
  }
};

const strategyFor = ({ origin, pathname, searchParams }: URL): Strategy | null => {
  if (origin !== location.origin) return null;
  if (pathname === OLD_GALLERY) return toGallery;
  if (pathname.endsWith("/")) return networkFirst;
  // Also updated, because GitHub answers an old hash with the new file.
  if (searchParams.has("h")) return cacheThenUpdate;
  if (pathname.startsWith("/js/")) return networkFirst;
  if (/^\/(fonts|blog)\//u.test(pathname)) return cacheThenUpdate;
  if (pathname.startsWith("/processed_images/")) return orOtherSize(cacheThenUpdate);
  if (pathname.startsWith("/photography/optimized/")) return orOtherSize(networkOnly);
  return pathname === "/search_index.en.json" ? networkFirst : null;
};

const download = async (path: string): Promise<Response> => {
  const response = await fetch(path, { cache: "no-cache" });
  if (!response.ok) throw new Error(`Status ${response.status}`);
  return response;
};

// A few at a time, so the page the visitor is looking at keeps most of the connection.
const forEach = async <Item>(items: Iterable<Item>, action: (item: Item) => Promise<void>): Promise<void> => {
  const waiting = [...items];
  const work = async (): Promise<void> => {
    for (let item = waiting.shift(); item !== undefined; item = waiting.shift()) await action(item);
  };
  await Promise.all(Array.from({ length: PARALLEL_DOWNLOADS }, work));
};

const matchesOf = (text: string, pattern: RegExp): string[] => [...text.matchAll(pattern)].map(([, match = ""]) => match);

// Scripts, styles, fonts, the search index and images of posts.
const filesOf = (html: string): string[] => matchesOf(html, /(?:src=|href=|url\()"(\/(?!processed_images\/)[^"]+\.(?:mjs|css|woff2|json|webp)(?:\?[^"]*)?)"/gu);

const canShow = async (image: string): Promise<boolean> => {
  try {
    await createImageBitmap(await (await download(image)).blob());
    return true;
  } catch {
    return false;
  }
};

// The smallest size, or the only one for browsers without AVIF.
const previewsOf = async (html: string): Promise<string[]> => {
  const previews = matchesOf(html, /(\/processed_images\/\S+) 480w/gu);
  const [sample] = previews;
  if (sample === undefined || await canShow(sample)) return previews;
  return matchesOf(html, /src="(\/processed_images\/[^"]+)"/gu);
};

const removeOthers = async (cache: Cache, paths: Set<string>): Promise<void> => {
  const others = (await pathsIn(cache)).filter((path) => !paths.has(path));
  await Promise.all(others.map((path) => cache.delete(path)));
};

// Returns the pages and all their files.
const keepPages = async (paths: string[]): Promise<Set<string>> => {
  const [visited, kept] = [await caches.open(CACHE), await caches.open(KEPT)];
  const known = new Set(await pathsIn(kept));
  const pages = new Map<string, Response>();
  const contents: string[] = [];
  const keep = async (path: string, response: Response): Promise<void> => {
    await kept.put(path, response);
    await visited.delete(path);
  };
  await forEach(paths, async (path) => {
    const page = await download(path);
    pages.set(path, page.clone());
    contents.push(await page.text());
  });
  const html = contents.join("\n");
  const files = new Set([...filesOf(html), ...await previewsOf(html)]);
  // Photos do not change, so a new version of the site costs little.
  const isMissing = (file: string): boolean => !(file.startsWith("/processed_images/") && known.has(file));
  await forEach([...files].filter(isMissing), async (file) => keep(file, await download(file)));
  // After their files, so a kept page is complete.
  await forEach(pages, ([path, page]) => keep(path, page));
  return new Set([...paths, ...files]);
};

// deploy.yml writes the version. A local build has none and is not kept.
const keepSite = async (): Promise<void> => {
  const kept = await caches.open(KEPT);
  const version = await (await download(VERSION)).text();
  if (await (await kept.match(VERSION))?.text() === version) return;
  const sitemap = await (await download("/sitemap.xml")).text();
  const pages = matchesOf(sitemap, /<loc>([^<]+)<\/loc>/gu).map((address) => new URL(address).pathname);
  const paths = await keepPages([...pages, OFFLINE_PAGE]);
  await kept.put(VERSION, new Response(version));
  await removeOthers(kept, paths.add(VERSION));
};

// With a lock, as in offline-photos.mts: opening a cache that was just deleted would create it again.
const openPhotos = async (): Promise<Cache | undefined> => navigator.locks.request(PHOTOS, async () => (await caches.has(PHOTOS) ? caches.open(PHOTOS) : undefined));

let latestRun = 0;
let photoPage: MessagePort | undefined;
const keepPhotos = async (): Promise<void> => {
  latestRun += 1;
  const run = latestRun;
  // False once the visitor removed the photos, or a newer run took over.
  const isWanted = async (): Promise<boolean> => await caches.has(PHOTOS) && run === latestRun;
  const cache = await openPhotos();
  if (!cache) return;
  const gallery = await stored(GALLERY) ?? await download(GALLERY);
  // The smaller of the two sizes of the viewer. It fills the screen of a phone.
  const photos = matchesOf(await gallery.text(), /data-srcset="(\S+) /gu);
  await removeOthers(cache, new Set(photos));
  const known = new Set(await pathsIn(cache));
  let count = known.size;
  photoPage?.postMessage({ count, total: photos.length });
  await forEach(photos.filter((path) => !known.has(path)), async (path) => {
    if (!await isWanted()) return;
    await cache.put(path, await download(path));
    count += 1;
    if (run === latestRun) photoPage?.postMessage({ count, total: photos.length });
  });
};

const keepApp = async (): Promise<void> => {
  try {
    await keepSite();
    await keepPhotos();
  } catch {
    // The next page tries again.
  }
};

// Every page of the app asks for it, also while an earlier request still runs.
let keeping: Promise<void> | undefined;
const keepAppOnce = (): Promise<void> => {
  keeping ??= keepApp().finally(() => { keeping = undefined; });
  return keeping;
};

const keepPhotosFor = async (page: MessagePort | undefined): Promise<void> => {
  photoPage = page;
  try {
    await keepPhotos();
  } catch {
    page?.postMessage("failed");
  }
};

// Until the new page is stored, its old copy stands in for it.
const moveGallery = async (): Promise<void> => {
  const copy = await stored(OLD_GALLERY);
  if (copy && !await stored(GALLERY)) await store(GALLERY, copy);
  // The page without a connection would list it next to the new one.
  await (await caches.open(CACHE)).delete(OLD_GALLERY);
};

self.addEventListener("install", (event) => {
  void self.skipWaiting();
  event.waitUntil(keepPages([OFFLINE_PAGE]).catch(() => undefined));
});

self.addEventListener("activate", (event) => {
  const enablePreload = "navigationPreload" in self.registration ? self.registration.navigationPreload.enable() : undefined;
  const deleteOldCaches = caches.keys().then((names) => Promise.all(names.filter((name) => !NEWEST_FIRST.includes(name)).map((name) => caches.delete(name))));
  event.waitUntil(Promise.all([enablePreload, deleteOldCaches, moveGallery()]));
});

self.addEventListener("fetch", (event) => {
  if (event.request.method !== "GET") return;
  const url = new URL(event.request.url);
  const strategy = strategyFor(url);
  if (strategy) event.respondWith(strategy(event, keyOf(url)));
});

self.addEventListener("message", (event) => {
  const addresses: unknown = event.data;
  if (addresses === "keep site") event.waitUntil(keepAppOnce());
  if (addresses === "keep photos") event.waitUntil(keepPhotosFor(event.ports[0]));
  if (!Array.isArray(addresses)) return;
  const urls = addresses.map((address) => new URL(String(address))).filter(strategyFor);
  event.waitUntil(Promise.all(urls.map((url) => load(event, new Request(url), keyOf(url)).catch(() => undefined))));
});

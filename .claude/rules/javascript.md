---
paths:
  - "static/js/**"
  - "static/sw.js"
---

# JavaScript

- One ES module per feature, no build step, loaded in the `<head>` (block `modules`) by the `module` component, so photos do not delay it. Modules run after the whole page is parsed anyway. `imports` lists what a module imports, also indirectly. Keep modules independent of each other.
- Modules enhance HTML that already works. Text goes in through `textContent`, never as HTML.
- State lives in the DOM as ARIA attributes or `data-*`, and the CSS reads it from there.
- A module may load late: keep what the visitor typed, opened or focused before it ran.
- Do layout reads together, before writes, and tie scroll work to `requestAnimationFrame`. Scroll listeners are passive.
- Focus: it moves into what opens and returns to what opened it. Older browsers drop the focus when its button is disabled, so move it first.
- Use `setAttribute("aria-…")`: supported Firefox versions lack `element.ariaLabel`. ESLint flags most other missing features.
- Announce changes that are only visible, such as "Copied", in an element with `role="status"`.
- `fuse-<version>.min.mjs` is the `fuse.basic.min.mjs` build from npm, updated by hand together with its references in `search.html` and `search.mjs`.
- `motion.mjs` and `popover-menu.mjs` are shared by several modules. Imports get no cache-busting hash, so an old copy may meet a new importer for a few minutes: keep the names and meaning of their exports.

## Service worker

- `static/sw.js` answers repeat visits from copies, and `offline.mjs` starts it. Pages come from the network first and from a copy only without a connection, so a new version shows at once. Scripts with a hash, fonts and small images come from the copy and update in the background, so a photo replaced under the same name shows one visit later. Scripts update too, because GitHub ignores the hash: right after a deploy, an old page gets the new script under its old hash. The largest photos, files over `MAX_BYTES` and the search index are not stored. Neither is anything in `/photography/private/`: a missing file there ends an access, and a copy would keep it.
- Browsers check `sw.js` itself on every visit, and a new version takes over at once. Change the number in `CACHE` to throw away all copies.
- To remove the worker, do not delete `sw.js`: browsers would keep the old one. Replace its content for some months with `self.addEventListener("install", () => self.skipWaiting()); self.addEventListener("activate", (event) => event.waitUntil(Promise.all([self.registration.unregister(), caches.keys().then((names) => Promise.all(names.map((name) => caches.delete(name))))])));`, and delete `offline.mjs`.
- `helpers.mjs` blocks the worker, so tests can replace requests. `offline.spec.mjs` allows it (`usesServiceWorker`) and brings its own server.
- What it stores is described in the privacy policy.

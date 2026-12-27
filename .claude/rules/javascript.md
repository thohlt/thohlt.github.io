---
paths:
  - "static/js/**"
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

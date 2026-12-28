---
paths:
  - "ts/js/table-of-contents.mts"
  - "sass/components/_table-of-contents.scss"
  - "templates/blog-post.html"
---

# Table of contents

- One `<details>` for all sizes. Below 1124px it is a bar that sticks under the header, with a list over the text; from there it is a sidebar. Media queries cannot use the fluid root size, so the width is in px in three places: `_breakpoints.scss`, `table-of-contents.mts` and the inline script in `blog-post.html`.
- Without JavaScript nothing would close the list after a pick, so there it is a static, open list.
- The bar's background is a `border-image` that reaches 0.25rem under the header, because a gap showed on tablets. It neither scrolls nor clips the list.
- Near the top of the page the contents start lower than where they stick, so `--toc-list-top` follows the scroll position. A height from the sticky position alone hid the last entries.
- The list opens and closes with a `clip-path`, so its entries stay in place. Safari up to 26.0 closes it at once. The corners of the turning arrow reach out of the sidebar, which must not scroll sideways for it.
- On short screens (phone in landscape) opening a list that does not fit scrolls the bar to its sticky position first.
- The current section is the last heading above a line at 25% of the screen. The line lies below a linked heading's stop on short screens, and moves to the bottom near the end of the page, so every section can become current. A picked entry stays current until the page scrolls.
- This stays in JavaScript: `:target-current` is Chromium-only and not exposed to screen readers.
- In the grid, the other children are placed with `> :not(.toc)`, because `> *` would outrank `.toc`.

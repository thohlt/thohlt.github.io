---
paths:
  - "static/js/search*.mjs"
  - "templates/search.html"
  - "templates/404.html"
  - "sass/components/_search.scss"
---

# Search

- `search_index.en.json` is searched in the browser with Fuse.js. The basic build has no extended search, so each word is searched on its own, results must match all of them, and the scores are added up.
- Highlights mark the typed words, or whole words around a fuzzy match. Zola leaves code blocks out of the index.
- `motion.mjs` moves the results while typing. They are new elements each time, so it recognizes them by their link.
- With `?q=` the head script sets `data-query`, and the CSS reserves a screen of height, so the results do not push the footer down.
- Without JavaScript the form goes to DuckDuckGo, limited to this site.
- `autofocus` lets people type before the module is ready, so it must not reset the field.

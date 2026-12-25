---
paths:
  - "static/js/search*.mjs"
  - "templates/search.html"
  - "templates/404.html"
  - "sass/components/_search.scss"
---

# Search

- `search-engine.mjs` searches `search_index.en.json` in the browser. It is our own code, without a library or DOM, so it can be tried in Node. Fuse.js was replaced because it matched parts of unrelated words ("chess" gave 5 pages) and missed swapped letters ("emial").
- The rules are similar to Algolia's. Typos (1 from 4 letters, 2 from 8) only count for a word that is found nowhere as typed. Results need every word except `STOP_WORDS`; only if no page has them all, the search gets more tolerant step by step, and the status line says so.
- Zola leaves code blocks and front matter out of the index and joins neighboring table cells ("CPUAMD"). `search.html` adds the posts' code blocks, the photo captions and the home page as JSON (`#search-extra`).
- With `?q=` the head script sets `data-query`, and the CSS reserves a screen of height, so the results do not push the footer down.
- Without JavaScript the form goes to DuckDuckGo, limited to this site.
- `autofocus` lets people type before the module is ready, so it must not reset the field.

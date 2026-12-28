---
paths:
  - "templates/**"
  - "zola.toml"
---

# Templates (Zola 0.23, Tera v2)

- Tera v2 is stricter than v1: a field of an undefined variable is an error, so use `page?.title or section?.title`, not `default()`. `base.html` also renders sections and the 404 page.
- A child template can only override blocks its parent defines. There are no macros: reusable pieces are components in `templates/components/`, called as `{{<icon name="blog"/>}}` without an import.
- `%+` is no date format here. ISO 8601 is `%Y-%m-%dT%H:%M:%S%:z`.
- `css.html` inlines a CSS file with `load_data` and strips the byte order mark grass puts in front of it.
- `minify_html` stays off: it rewrites the CSS into range media queries, which break before Safari 16.4 and Chrome 104, and drops `border-image: none` and `type="submit"`.
- Inline scripts (`ts/js/inline/`, component `inline_script`) only do what must happen before the first paint: theme, `data-js` and `data-prerendering` (`head.html`), open contents on wide screens (`blog-post.html`), space for results (`search.html`), cover for photo links (`photos.html`).
- The Content-Security-Policy in `base.html` runs scripts of this site only, and inline ones only by their hash. A template with an inline script names it in the block `script_hashes`, or the browser blocks it and `pages.spec.ts` fails. No `onclick` or other handlers in the HTML. `zola serve` has no policy, so test with `zola build`. The alias pages have none either: they only redirect.
- Controls that need JavaScript are in the HTML from the start with the class `requires-js`, so nothing shifts. `no-js` marks their fallbacks.
- `base.html` cuts the host out of all links and images (`own_host`), so `zola serve` also works through a tunnel or in the local network. Canonical, Open Graph and JSON-LD addresses keep it. In scripts, use the path only.
- Every page has a one-line drawing in its header: `extra.doodle` names it, `doodle.html` has the paths; those with the class `accent` get the link color. `sketch.html` has the small ones beside headings, called in Markdown right before the heading. Paths need `pathLength="1"` to be drawn in, and end at the ground line. `doodles.spec.ts` checks that no drawing touches the title.
- `title-line.html` has eight lines that lead from the title to that drawing. A page gets one by the length of its title and description. They are drawn to the left from `M2 73`, where every drawing starts, and cut off at the title: where common screens cut (150 to 245, 420 to 430 and 490 to 545 units from the end), leave out loops and zigzags. These are at most 11 units high, or they touch the title.
- `anchor-link.html` replaces Zola's heading anchor so the heading text stays the accessible name.
- Links to other sites need `rel="external"` for their icon. Zola adds it in Markdown, templates set it by hand (not on links that are only an icon).
- The sitemap leaves out `/page/1/`, which only redirects, `/offline/`, which the service worker shows without a connection, and `/original-frame/`, which loads private originals. The app keeps every page of the sitemap.

# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Overview

Personal website (thilohohlt.com) built with the [Zola](https://www.getzola.org) static site generator. No JS build step, no package manager for the site itself. Browser tests are in `tests/`.

## Standards

These apply to every change.

- Priorities: performance, accessibility and SEO. Optimize each as far as possible, and aim for the fastest loading times and the best scores in Lighthouse, PageSpeed Insights and Core Web Vitals.
  - Accessibility: semantic HTML, keyboard use, visible focus, screen readers, good contrast, reduced motion.
  - SEO: good titles and descriptions, structured data, correct canonical links and sitemap.
- Modern features: prefer the most modern HTML, CSS and JavaScript with reasonably good browser support. Always add a fallback where browsers that are a few years old (such as Safari on an older iPad) lack a feature, so content and core functions still work. Internet Explorer is not supported. See "Browser support" for the versions and known pitfalls.
- Research: before building a feature, look up how to do it well. Use trustworthy sources (MDN, web.dev, the W3C and WHATWG specifications, WCAG, Can I use, Baseline, recognized experts) and learn from very reliable sites such as MDN.
- Comments: keep them to the absolute minimum. Code should explain itself through clear names and structure. Only where that is not possible, or a comment really helps (such as the reason for a browser workaround), add a very short one.
- Core content works without JavaScript.
- Avoid unnecessary dependencies, third-party requests and tracking, and follow security best practices.
- Everything looks right and works on phone, tablet and desktop, in light and dark mode.
- Testing: test changes before calling them done, in Chromium, Firefox and WebKit (Safari's engine) where possible, and say what was not tested.
- Language: all text on the site is American English ("recognize", "toward", "email" without a hyphen, dates like "December 22, 2026").

## Commands

- `zola serve`: local dev server with live reload
- `zola build`: build into `public/` (gitignored)
- `zola check`: build and validate, including external links (`--skip-external-links` for offline)
- `npm test --prefix tests`: browser tests on `public/`, built with `--base-url http://localhost:8080` (run `npm ci --prefix tests` once; the `verify` skill has the full steps)
- `npm run compare --prefix tests`: screenshots of `public/` next to those of `origin/main`, report in `tests/comparison/report`
- `tests/old-browsers.sh v1.21.0-focal`: the page and feature tests in the oldest supported browsers (`v1.56.0-noble` for Safari 26.0, needs Docker)
- `./optimize-images.sh`: generate the large WebP versions of new photos (needs ImageMagick `magick`). Optional: without it the build makes them from the JPG, which is slower.

The first build after a clean checkout takes about 10 s because Zola makes the gallery thumbnails; they are cached in `static/processed_images/` (gitignored).

## Automation

- `.github/workflows/deploy.yml`: every push to `main` (and once a year on January 1st, for the footer year) runs all checks from `ci.yml`, and only if they pass builds and force-pushes `public/` to the `gh-pages` branch that GitHub Pages serves (no Docker image: the former `shalzz/zola-deploy-action` built one from Docker Hub, which rate-limits the shared runner IPs and made deploys fail). Then it waits until `version.txt` on the live site names this deploy and opens every live page.
- `.github/workflows/ci.yml`: on pull requests, and from `deploy.yml` before publishing. One job builds (internal links, every listed photo has its JPG, html-validate with `.htmlvalidate.json`), and the others test that build: current Chromium, Firefox and WebKit; older ones from Playwright's Docker images (`tests/old-browsers.sh`); Lighthouse CI (`lighthouserc.json`: accessibility, best practices and SEO must be 100, CLS under 0.05). On pull requests a screenshot comparison with the target branch lists what changed in the job summary; differences do not fail it. "All checks" sums them up, for a branch rule.
- `.github/workflows/links.yml`: weekly external link check.
- `.github/actions/`: `setup-zola` (version and checksum) and `pull-photos` (only the WebP photos from Git LFS, plus the JPG of any photo without a WebP yet, cached between runs to save LFS bandwidth).
- Actions are pinned to full commit SHAs with the version in a comment. Dependabot updates them and the test packages monthly, a week after a release.

Keep `ZOLA_VERSION` in `.github/actions/setup-zola/action.yml` in step with the local Zola version (currently 0.23.6), and `ZOLA_SHA256` with it (`sha256sum` of the release archive).

## Zola 0.23 / Tera v2 constraints

Templates use Tera v2, which is stricter than v1:
- Accessing a field of an undefined variable is an error. `base.html` is rendered for pages, sections and the 404 page, so it uses optional chaining (`page?.title or section?.title or "..."`) instead of `default()`.
- A child template can only override blocks the parent defines, and `{% endblock name %}` must match its opening name.
- `%+` is not a supported date format. Use `%Y-%m-%dT%H:%M:%S%:z` for ISO 8601.

## Architecture

### File layout

- `templates/base.html` is the page shell: skip link, site header, `<main>` with the page header (title, date) and content, footer. Child templates fill `content` and optionally `head`, `body_scripts`, `title`, `description`, `header` and `container_class`.
- `templates/partials/` holds the pieces of that shell, included from `base.html`: `head.html` (meta, canonical, Open Graph, icons, font preload, the pre-paint inline script and the inlined CSS), `site-header.html` (logo, nav, theme button and menu; the nav entries are the `menu_items` list at the top) and `site-footer.html`.
- `templates/components/` holds reusable pieces (Tera v2 has no macros), called without an import:
  - `{{<icon name="blog"/>}}`: decorative SVG icons, `aria-hidden`; the link or button around it carries the `aria-label`.
  - `{{<image path="blog/post/file.png" alt="..."/>}}`: content images in Markdown (see "Images in posts").
  - `{{<lightbox noun="photo" caption={true}/>}}`: the dialog that `lightbox.mjs` fills, on the photography page and in posts with images.
  - `{{<logo/>}}`, `{{<post_meta date={...} reading_time={...}/>}}` (date and optional reading time under a title).
  - `{{<module src="js/name.mjs"/>}}`: a cache-busted `<script type="module">` tag.
- `templates/anchor-link.html` overrides Zola's heading anchor so headings keep their visible text as accessible name.
- `sass/style.scss` only lists `@use` lines, in cascade order. The partials are grouped by role:
  - `abstracts/`: Sass-only helpers that output nothing: `_breakpoints.scss` and `_mixins.scss` (nav item, popover panel, small-caps label, visually hidden). Use them with `@use "../abstracts/mixins" as *`.
  - `base/`: reset, `@font-face`, `_tokens.scss` (all custom properties in `:root`: colours from the `$colors` map as `light-dark()`, with a fallback for older browsers, borders, sizes, `--content-width`, `--nav-size`; `--underline` is in whole px because browsers round border widths down, and a fractional one would leave a gap under the sticky TOC bar), element defaults, utilities (`.container`, `.visually-hidden`, `.skip-link`, `.requires-js`) and print styles (last, so they win).
  - `layout/`: site header, page, site footer.
  - `components/`: one file per feature (prose, blockquotes, external links, post list, code block, post nav, table of contents, search, gallery, lightbox, highlights).
- CSS is not linked: Zola compiles it (`compile_sass = true`, the grass compiler) and `head.html` inlines `style.css` with `load_data`. grass prints Sass variables inside `clamp()` literally, so interpolate them: `#{$name}`.
- `static/js/` holds one ES module per feature, loaded at the end of `<body>` with the `module` component: `theme-switcher`, `search-shortcut` (all pages), `code-blocks`, `table-of-contents` (posts), `heading-highlight` (posts, home page and privacy policy), `search`, `gallery-filter`, `lightbox`. No build step. Inline scripts are only used for work that must happen before the first paint: the saved theme and `data-js` in `partials/head.html`, the wide TOC's open state in `blog-post.html`, the space for the results in `search.html`, and the cover for `#photo` links in `photography.html`.
- Controls that only work with JavaScript (theme button, gallery filter) have the class `requires-js`. The head script sets `data-js` on `<html>` before the first paint and the CSS hides `.requires-js` without it, so they are present from the start and nothing shifts when the modules load. The opposite class `no-js` marks no-JS fallbacks (hidden when `data-js` is set).
- `minify_html` is off: its CSS minifier (lightningcss without browser targets) rewrote the inlined CSS into newer syntax, such as range media queries. grass already compresses the CSS. grass starts it with a byte order mark, which `head.html` strips before inlining.
- The viewport meta has `viewport-fit=cover`, so the page reaches under notches and, in Chrome on Android (edge-to-edge since Chrome 135), under the gesture bar once the toolbar scrolls away; without it `env(safe-area-inset-*)` stays 0 there. `--gutter` (`max(1rem, left/right insets)`) keeps `.container` content out of a notch, and the footer adds the bottom inset to its padding.

### Features

- Nav: Blog and Photography are plain links (`menu_items` in `partials/site-header.html`). Each has a Heroicons icon (pencil-square, camera) and a text label: below 30em (`$nav-labels`) the icon shows and the label is visually hidden, so it stays the accessible name; from 30em the text shows instead. No collapsible menu (by request, one click less). The current page is highlighted like the other nav items. Search, RSS and the theme button are icon links after them.
- Each content page chooses its template in front matter (`template = "..."`). `content/blog/_index.md` sets `blog.html` for the paginated list (`paginate_by = 3`) and `page_template = "blog-post.html"` for posts.
- Blog posts live in `content/blog/YYYY-MM-DD_slug/index.md` as page bundles, with co-located images. Front matter has `title`, `description`, `authors` and `date`.
- Search: `build_search_index = true` with `index_format = "fuse_json"` writes `search_index.en.json`. `templates/search.html` fetches it on the client and searches it with Fuse.js, self-hosted at `static/js/fuse-<version>.min.mjs` (the `fuse.basic.min.mjs` build from npm; update the file and its references in `search.html` and `search.mjs` by hand). Each word of the query is searched on its own (fuzzy) and results must match all words, ranked by total score (the basic Fuse build has no extended search). Highlights mark the query words where they appear as typed, otherwise whole words around the fuzzy match. Results show a type label, title, description and an excerpt with `<mark>` highlights (no score). Zola leaves code blocks out of the index. The query is kept in `?q=`. When the page opens with one, an inline head script sets `data-query` on `<html>` and the CSS reserves a viewport of height for the results, so they do not push the footer down (layout shift). Without JavaScript the same form is a GET form to DuckDuckGo with a hidden `sites` field (the host of `base_url`), with a `no-js` hint and submit input (an `<input type="submit">`, because `minify_html` drops `type="submit"` from a button); `search.mjs` cancels the submit.
- Blog posts (`blog-post.html`, `container_class` `post`): copy buttons on code blocks (Heroicons clipboard icons from a `<template>`, announced through a visually hidden `role=status`), a short `:target` highlight when jumping to a heading, reading time, and older/newer post links.
- Images in posts (`components/image.html`): lossless WebP (`resize_image` without `quality`), because lossy compression and repeated rescaling blur the small text in screenshots. From 1800px viewport width the text column is fixed (907px), so `<source>`s for 100%, 125% and 150% display scaling have exactly one image pixel per screen pixel; `_post-image.scss` sets the matching widths (change both together, and when the column width changes). Elsewhere the browser scales down from 1400px or the full size. Do not add sizes just above the displayed width: browsers scale those with a blur (measured: about 25% less edge contrast), more than from a clearly larger image. Take screenshots as large as possible (1814px or wider is sharp in the column on 2x screens).
- Enlarging images in posts: each image links to its full-size WebP (works without JavaScript), and `lightbox.mjs` opens it in the same lightbox as the gallery, with these differences: no caption, no photo id in the URL, never wider than the image's own pixels, no arrows for a single image, and a zoom button (`zoom={true}`; a click on the image does the same) that shows up to 2.5 times the fitted size and scrolls (`data-magnified`: the figure becomes the scroller, arrow keys scroll, swipes are off). An expand icon in the corner shows on hover and focus, and always on touch screens.
- Table of contents (`nav.toc > details`), one markup for all sizes, switched at `(min-width: 1124px)` (about 65rem at the fluid root size; media queries can't use the root size, so it is px, and the same value is in `abstracts/_breakpoints.scss`, `table-of-contents.mjs` and the inline script in `blog-post.html`):
  - Narrow: a bar that sticks below the site header and shows "Contents · current section". The list opens over the text (absolutely positioned), focuses the current entry (scrolled into view), and closes on pick, outside click or Escape. The full-width background and line use `border-image` outset, which neither scrolls nor clips the list.
  - Wide: a sticky sidebar in a second grid column next to the 70ch text (`grid-row: 1 / span 2` so sticky works for the whole post; the other children are placed with `> :not(.toc)`, because a `> *` rule there would outrank `.toc`). The post, nav and footer move left only as far as needed (`clamp()` margin), so it fits from 1124px. Open by default, and the summary collapses it. The current entry is kept in view if the list scrolls.
  - The list's height is capped at the room below it (`--toc-room`, with 1rem and the bottom safe area left free). `table-of-contents.mjs` keeps `--toc-list-top` up to date while scrolling, because near the top of the page the TOC starts below the title, lower than where it sticks; a height based on the sticky position alone ran past the screen and hid the last entries. If a narrow, short screen (phone in landscape) leaves less than half its height for a list that does not fit, opening it scrolls the bar to its sticky position first.
  - The `<details>` is rendered `open`; the inline script in `blog-post.html` closes it on narrow screens before the first paint. Without JavaScript nothing would close the narrow overlay after a pick, so there (`:root:not([data-js])`) the TOC is a static, open, in-flow list at the top of the post.
  - The section being read gets `aria-current="location"` (bold, link colour and a bar: not colour alone), rAF-throttled. It is the last heading above a reading line at 25% of the viewport, or below the headings' scroll margin if that is lower (short screens, so a jump lands on the picked section); near the end of the page the line moves down to the viewport bottom, so the last sections can still become current. A picked entry stays current until the page scrolls. CSS `:target-current` is Chromium-only and not exposed to assistive tech, so this stays in JS.
  - `minify_html` breaks `border-image: none` (it drops the value); use the longhands.
- Themes: light, dark or system (default). The nav has a theme button (Heroicons sun/moon/computer-desktop, after RSS) that opens a `popover` menu anchored below it with CSS anchor positioning (`anchor()` insets, not `position-area`, which stretched the menu over the whole screen height in Safari 26.0; without anchor positioning, as in Safari before 26, `theme-switcher.mjs` sets the insets from the button's position); the light palette is deliberately soft (off-white `#f4f4f2`, dark grey `#3a3a3a` text); the choice goes to `localStorage.theme` and sets `data-theme` on `<html>`, which switches `color-scheme`. A tiny classic script in `partials/head.html` applies the saved choice before the first paint (no flash), the `theme-color` metas follow it, and a `storage` listener syncs open tabs. Code blocks follow the theme: Zola renders dual highlighting themes (`github-light-high-contrast` / `github-dark-high-contrast`) as inline `light-dark()` colours, and the CSS overrides the inline `color-scheme` on `<pre>` with `inherit` so the switcher applies to code too.
- Highlights in articles (`components/_mark.scss`): `<mark>` is yellow, and `<mark class="orange">`, `red`, `pink`, `purple`, `blue`, `teal` or `green` pick another colour (`mark-*` in the `$colors` map, a light and a dark value each, text contrast at least 5.5:1). Markdown works inside. Links in a highlight take the text colour. The colours are printed too. Search results keep the plain `mark` style from `base/_elements.scss`.
- Page titles are underlined by four bars that get thinner and lighter downwards and fade out to the right (the `bar()` function in `layout/_page.scss`, background gradients in whole px).
- External links: links to other sites end in the Heroicons micro `arrow-top-right-on-square` icon (`components/_external-link.scss`). The selector is `a[rel~="external"]`: Zola adds `rel="external"` to Markdown links to other sites by default (`external_links_external`); template links set it by hand (the footer's text links do, icon-only links don't). The icon is a mask over `currentColor` (link colour in both themes) in the padding of an `::after` that holds only a word joiner, so it never wraps alone; the mask image covers the whole `::after` box (`100% 100%`, the SVG viewBox is 1.2 icons wide and `preserveAspectRatio` keeps the icon at 1em on the right), because Safari paints the part of an inline box outside a smaller no-repeat mask tile solid (a frame around the icon), and `content: ... / " (external)"` gives screen readers the hint. Print shows the URL instead.
- Site-wide: `/` opens or focuses the search, no smooth scrolling (by request, it feels slow), print styles, and the 404 page suggests a search built from the broken URL.
- Logo and icons: a terminal prompt. The nav logo (`components/logo.html`) is ">th" in JetBrains Mono (real glyph outlines at 22px per em, one cell per character; the chevron in `var(--color-text-muted)`, "th" in `currentColor`) with an underscore cursor in `var(--color-link)`; the viewBox starts at x -13 so the original "th_" coordinates stay as they were, and at y -2 so the ink (y 2 to 18) is centred on the 24px nav icons. `favicon.svg` is the prompt without the letters: a chevron (3-unit stroke) and the blue cursor (10×4, edges on even units) in a circle on a 32 grid. It switches with `prefers-color-scheme` inside the SVG: #3a3a3a circle, #f4f4f2 chevron, #8ec5ff cursor in light mode; #e5e5e5, #262626, #2a62a3 in dark mode. `favicon.ico` is the light-mode version; the PNGs are the chevron and cursor on a full #3a3a3a square. The set follows Evil Martians' "How to Favicon" (the current minimal set): `favicon.ico` (32×32 only, for legacy browsers and tools that fetch `/favicon.ico`; linked with `sizes="32x32"` so Chrome still picks the SVG), `favicon.svg` (modern browsers, dark mode), `apple-touch-icon.png` (180, opaque, iOS rounds the corners) and `site.webmanifest` with `icon-192.png`, `icon-512.png` and `icon-mask.png` (512, mark inside the maskable safe zone) for Android home screens. `icon-512.png` is also the `og:image`. To change them, render the SVG again (e.g. Playwright screenshots, ImageMagick for the ICO).
- Privacy policy (`content/privacy-policy/index.md`, linked in the footer, uses the `legal-disclosure.html` template): it describes what the site really does (GitHub Pages hosting, the `theme` key in localStorage, client-side search with the DuckDuckGo fallback, originals from Git LFS, no cookies or third-party requests). Update it and its "Last updated" date when any of that changes, for example a new embed, form, storage key or host.
- RSS goes to `rss.xml`, using `title`/`description` from `zola.toml`.
- Drafts: unfinished posts go on `main` with `draft = true` in front matter. Zola leaves them out of the build entirely (no HTML, no co-located images, not in the blog list, RSS, sitemap or search index). Preview them with `zola serve --drafts`; never pass `--drafts` in a workflow. A published page that links to a draft fails `zola check`/`zola build`. To publish, remove `draft` and set `date` (the folder's date prefix is not part of the URL). The repo is public, so drafts are readable on GitHub, just not on the site. Zola has no scheduling: a future `date` is published at once.

New post front matter (`content/blog/YYYY-MM-DD_slug/index.md`):

```toml
+++
title = ""
description = ""
authors = ["Thilo Hohlt"]
date = 2026-12-13
draft = true
+++
```

### Browser support

Modern features stay, with fallbacks for browsers from about 2022 on: Chrome and Edge 90+, Firefox 98+ (including ESR 115) and Safari 15.4+. Test with an old Chromium build (e.g. 100 from the `chromium-browser-snapshots` bucket, launched through Playwright's `executablePath`).

- Colours: `@supports not (color: light-dark(...))` sets them from `prefers-color-scheme` and `data-theme`, also on `::backdrop`, which does not inherit from the dialog there.
- Custom properties accept any value, so a declaration with `var()` cannot fall back by repetition; use `@supports` (`--viewport-height` is `100vh` without `dvh`, the lightbox uses `vw`/`vh` without container query units, the title bars skip `color-mix()`).
- Media queries use `min-width` / `not all and (min-width: ...)`, not range syntax.
- Use `transform`, not `translate`/`rotate`/`scale`; `-webkit-mask` next to `mask`; a class instead of `:has()` (`has-toc` on `<body>`, `data-lightbox-open` on `<html>`).
- Without the popover API, `theme-switcher.mjs` toggles `data-open` on the menu. Without `@property`, `lightbox.mjs` converts `rem` itself.
- JavaScript: no `toSorted`, `findLastIndex`, `.at()`, `URLSearchParams.size` or ARIA reflection (`el.ariaLabel`); use `setAttribute`.
- Older browsers show code without syntax colours (Zola's inline `light-dark()`).

### Fonts

Self-hosted in `static/fonts/` under the SIL Open Font License (licence files next to them): Atkinson Hyperlegible Next (body, by the Braille Institute, made for legibility) and JetBrains Mono (code; it has the box-drawing characters used in terminal output). The `@font-face` rules and metric-adjusted fallbacks are at the top of `sass/style.scss`, and `base.html` preloads the regular body font. Root font size is fluid: `clamp(100%, 0.8rem + 0.4vw, 125%)`, so 16px on phones and up to 20px on large screens; layout sizes are in rem/ch and scale with it.

The variable TTFs from [google/fonts](https://github.com/google/fonts) were cut down with fontTools (`pip install fonttools brotli`):

```sh
U="U+0020-007E,U+00A0-00FF,U+0131,U+0152-0153,U+02C6,U+02DA,U+02DC,U+2000-206F,U+20AC,U+2122,U+2190-2193,U+2212,U+2248,U+FFFD"
fonttools varLib.instancer "AtkinsonHyperlegibleNext[wght].ttf" wght=400:700 -o next.ttf
fonttools varLib.instancer "AtkinsonHyperlegibleNext-Italic[wght].ttf" wght=400:700 -o next-italic.ttf
fonttools varLib.instancer "JetBrainsMono[wght].ttf" wght=400 -o mono.ttf
pyftsubset next.ttf --unicodes="$U" --flavor=woff2 --layout-features='kern,liga,calt,ccmp,locl,mark,mkmk' --output-file=atkinson-hyperlegible-next.woff2
pyftsubset next-italic.ttf --unicodes="$U" --flavor=woff2 --layout-features='kern,liga,calt,ccmp,locl,mark,mkmk' --output-file=atkinson-hyperlegible-next-italic.woff2
pyftsubset mono.ttf --unicodes="$U,U+2500-257F" --flavor=woff2 --layout-features='kern,ccmp,locl,mark,mkmk' --output-file=jetbrains-mono.woff2
```

If a post needs characters outside this range, add them to `U` and run the commands again.

### Photography gallery

- Originals: `static/photography/DSC*.JPG`, as they come from the camera. WebP versions: `static/photography/optimized/DSC*.WEBP`. Both are stored in **Git LFS** (see `.gitattributes`); CI and the deploy pull only the WebPs.
- The originals are not published to GitHub Pages (`ignored_static` in `zola.toml`): 100 of them were about 0.8 GB of the 1 GB Pages limit. The lightbox's "Original" link opens them from Git LFS instead (`extra.originals_url`, `media.githubusercontent.com/media/<owner>/<repo>/main/...`), which serves them as `image/jpeg`, so they open in the browser. Raw links to normal git files and release assets would download instead. Each opened original counts against the LFS bandwidth quota (10 GiB a month free; beyond that metered, and blocked for the month if the LFS budget is $0). An original only works once its commit is on `main`.
- The photo list is data in `content/photography/index.md` front matter: `[[extra.photos]]` entries with `file`, `caption` and `year`. `photography.html` renders them in reverse order (newest at the bottom of the file shows first) and maps `X.JPG` to `optimized/X.WEBP` by string replacement. Filenames therefore have to keep the uppercase `.JPG` extension.
- The grid shows 480/960 px WebP thumbnails that Zola makes at build time with `resize_image` (`srcset`/`sizes`, width/height, lazy loading after the first row). Each thumbnail links to the large WebP, so the page works without JavaScript. If the large WebP is missing, the template makes it from the JPG.
- To add a photo: copy the JPG into `static/photography/`, run `./optimize-images.sh` (it skips files that already exist), then append an `[[extra.photos]]` entry.
- Without JavaScript a `no-js` note above the grid says that photos open on their own and the filter is not available.
- A country/year filter (country = the part of `caption` after the last comma) hides non-matching items and is kept in `?country=`/`?year=`. The year select only renders when there is more than one year. There is deliberately no pagination: the thumbnails are lazy-loaded, and pagination would split the filter and lightbox navigation.
- No animations or transitions on the photography page (by request): no fades. Hover/focus on a thumbnail dims it (brightness 0.7) and shows a white expand icon on a translucent dark round chip (no border, by request), so it reads on any photo. The icon is a centred `background` on the `::before` chip, not `content: url()`, which sat on the text baseline and looked off-centre.
- The lightbox is a single modal `<dialog>` filled by `static/js/lightbox.mjs`: prev/next buttons, arrow keys, Escape and backdrop click to close, focus goes back to the photo. The current photo stays until the next one is decoded (whichever of the large photo or the thumbnail is ready first, then the large one), so there are no empty frames; decoded images are cached for the current photo and its neighbours only. Opening `#id` links: a small head script covers the page (`data-opening-photo`) and starts the download before the body loads. `lightbox.mjs` sets `data-ready` on the dialog; if it is missing at `load` (module blocked or failed), the head script removes the cover so the page never stays covered. The dialog covers the whole viewport and the photo is as large as fits (`min(100%, 100dvh * ratio)`, the dialog width so a classic scrollbar does not cut it; no margin or frame); the figure is `display: contents`, so the caption and buttons sit at the viewport edges and only overlap the photo where it reaches that edge, and a click beside the photo lands on the dialog and closes it. `lightbox.mjs` sets `data-controls` on the dialog from the widest photo of the set (so the buttons stay put while paging): `side` when the arrows (`--control`, 2.75rem) fit beside that photo, with the arrows at the left and right edges and the "n of m" count next to the close button; otherwise `below`, a floating bar at the bottom centre with the arrows around the count (disabled arrows dimmed there, not hidden), and the photo shrinks by the bar height so nothing covers it. The bar sits above `env(safe-area-inset-bottom)` (Android gesture bar, iPhone home indicator) plus a gap of up to 1rem when the widest photo leaves room for it (`--gap`, computed in CSS with container query units on the dialog). Edge tabs (close, count, caption, side arrows) reach the screen edge but pad their content out of the safe area insets. The insets and `--control` are registered with `@property` as lengths so `lightbox.mjs` can read them in px. It is recalculated on resize. The gallery width is capped at `--gallery-max` (1440px) so the fluid font size does not stretch it. The nav, title and footer deliberately keep the normal 70ch width there, so nothing shifts when switching pages. Home/End, swipe on touch (`lightbox.mjs` cancels one-finger `touchmove`s, and the dialog has `touch-action: pinch-zoom`, so a drag is only ever a swipe and never a browser pan: after a drag the browser did not scroll, Chrome on Android drops the click of the next tap, so the first tap beside the photo after a swipe did nothing. Reproduce with CDP `Input.dispatchTouchEvent` (a long drag, then a tap); `synthesizeTapGesture` gives no click in headless. Two fingers are left alone for pinch zoom; when zoomed in, `data-zoomed` from `visualViewport` gives `touch-action: auto` back and swipes and the cancelling are off, so a drag pans the zoomed photo), preloads the neighbours and keeps the photo id in the URL hash (`#00079`), so photos can be linked directly.

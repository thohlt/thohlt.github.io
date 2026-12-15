# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Overview

Personal website (thilohohlt.com) built with the [Zola](https://www.getzola.org) static site generator. The scripts are TypeScript, compiled by `tsc` (npm, no bundler). No tests.

## Commands

- `npm ci`, then `npm run build`: type-check `src/*.mts` and compile it to `static/js/*.mjs`. Zola needs the compiled files (the templates cache-bust them), so run this once before `zola serve` or `zola build` in a fresh checkout.
- `npm run watch`: recompile on change; run it next to `zola serve`, which reloads when `static/js/` changes
- `zola serve`: local dev server with live reload
- `zola build`: build into `public/` (gitignored)
- `zola check`: build and validate, including external links (`--skip-external-links` for offline)
- `./optimize-images.sh`: generate the large WebP versions of new photos (needs ImageMagick `magick`). Optional: without it the build makes them from the JPG, which is slower.

The first build after a clean checkout takes about 10 s because Zola makes the gallery thumbnails; they are cached in `static/processed_images/` (gitignored).

## Automation

- `.github/workflows/deploy.yml`: every push to `main` (and once a year on January 1st, for the footer year) compiles the TypeScript, then builds and publishes to GitHub Pages with `shalzz/zola-deploy-action`. Git LFS objects are cached between runs to save LFS bandwidth.
- `.github/workflows/ci.yml`: on pull requests and pushes, type-checks and compiles the TypeScript, checks internal links, builds, checks every listed photo has its JPG, validates the HTML with html-validate (`.htmlvalidate.json`, standard + a11y presets) and runs Lighthouse CI (`lighthouserc.json`: accessibility, best practices and SEO must be 100, CLS under 0.05).
- `.github/workflows/links.yml`: weekly external link check.
- `.github/workflows/links.yml` also compiles the TypeScript first, because `zola check` builds the site.
- Dependabot keeps the GitHub Actions and the npm dev dependencies up to date (except `fuse.js`, see Search).

Keep `ZOLA_VERSION` in the workflows and the deploy action's version in step with the local Zola version (currently 0.23.6). TypeScript is pinned in `package.json` (currently 7.0.2, the Go-native compiler).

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
  - `{{<image path="blog/post/file.png" alt="..."/>}}`: content images in Markdown (WebP, width/height, lazy).
  - `{{<logo/>}}`, `{{<post_meta date={...} reading_time={...}/>}}` (date and optional reading time under a title).
  - `{{<module src="js/name.mjs"/>}}`: a cache-busted `<script type="module">` tag.
- `templates/anchor-link.html` overrides Zola's heading anchor so headings keep their visible text as accessible name.
- `sass/style.scss` only lists `@use` lines, in cascade order. The partials are grouped by role:
  - `abstracts/`: Sass-only helpers that output nothing: `_breakpoints.scss` and `_mixins.scss` (nav item, popover panel, small-caps label, visually hidden). Use them with `@use "../abstracts/mixins" as *`.
  - `base/`: reset, `@font-face`, `_tokens.scss` (all custom properties in `:root`: colours with `light-dark()`, borders, sizes, `--content-width`, `--nav-size`; `--underline` is in whole px because browsers round border widths down, and a fractional one would leave a gap under the sticky TOC bar), element defaults, utilities (`.container`, `.visually-hidden`, `.skip-link`, `.requires-js`) and print styles (last, so they win).
  - `layout/`: site header, page, site footer.
  - `components/`: one file per feature (prose, post list, code block, post nav, table of contents, search, gallery, lightbox).
- CSS is not linked: Zola compiles it (`compile_sass = true`, the grass compiler) and `head.html` inlines `style.css` with `load_data`. grass prints Sass variables inside `clamp()` literally, so interpolate them: `#{$name}`.
- `src/` holds one TypeScript module per feature (`.mts`), compiled one-to-one by `tsc` to `static/js/*.mjs` and loaded at the end of `<body>` with the `module` component: `theme-switcher`, `search-shortcut` (all pages), `code-blocks`, `table-of-contents`, `heading-highlight` (posts), `search`, `gallery-filter`, `lightbox`. The compiled files are gitignored; the vendored Fuse.js build is the only file checked in under `static/js/`.
- TypeScript setup (`tsconfig.json`): `strict` plus `noUncheckedIndexedAccess` and `exactOptionalPropertyTypes`; `erasableSyntaxOnly` (no enums, namespaces or parameter properties), so the output is the source without its types (`target: esnext`, no downlevelling); imports name the source file (`./dom.mts`) and `rewriteRelativeImportExtensions` turns them into `.mjs`; `noEmitOnError`, so a type error stops the build.
- `src/dom.mts` holds the shared DOM helpers. Look elements up with `required(selector, Type, parent?)`, `requiredAll(...)` or `childrenOf(parent, Type)` rather than a bare `querySelector`: they check the element type at runtime (the template is the source of truth, and types can't see it) and throw with the selector in the message. `eventElement(event)` narrows `event.target`. Read `data-*` values with `dataset["name"]` and parse them into a typed object (see `detailsOf` in `lightbox.mts`). Imports between modules are not cache-busted (only the entry scripts are), so keep `dom.mts` exports stable.
- Inline scripts (plain JavaScript in the templates) are only used for work that must happen before the first paint: the saved theme and `data-js` in `partials/head.html`, the wide TOC's open state in `blog-post.html`, and the cover for `#photo` links in `photography.html`.
- Controls that only work with JavaScript (theme button, gallery filter) have the class `requires-js`. The head script sets `data-js` on `<html>` before the first paint and the CSS hides `.requires-js` without it, so they are present from the start and nothing shifts when the modules load. The opposite class `no-js` marks no-JS fallbacks (hidden when `data-js` is set).
- `minify_html = true` minifies the output HTML.

### Features

- Nav: Blog and Photography are plain links (`menu_items` in `partials/site-header.html`). Each has a Heroicons icon (pencil-square, camera) and a text label: below 30em (`$nav-labels`) the icon shows and the label is visually hidden, so it stays the accessible name; from 30em the text shows instead. No collapsible menu (by request, one click less). The current page is highlighted like the other nav items. Search, RSS and the theme button are icon links after them.
- Each content page chooses its template in front matter (`template = "..."`). `content/blog/_index.md` sets `blog.html` for the paginated list (`paginate_by = 3`) and `page_template = "blog-post.html"` for posts.
- Blog posts live in `content/blog/YYYY-MM-DD_slug/index.md` as page bundles, with co-located images. Front matter has `title`, `description`, `authors` and `date`.
- Search: `build_search_index = true` with `index_format = "fuse_json"` writes `search_index.en.json`. `templates/search.html` fetches it on the client and searches it with Fuse.js, self-hosted at `static/js/fuse-<version>.min.mjs` (the `fuse.basic.min.mjs` build from npm). Its types come from `src/fuse-<version>.min.d.mts`, which re-exports those of the `fuse.js` dev dependency. To update, change the vendored file, the `fuse.js` version in `package.json`, the `.d.mts` file name and the references in `search.html` and `search.mts` together. Each word of the query is searched on its own (fuzzy) and results must match all words, ranked by total score (the basic Fuse build has no extended search). Highlights mark the query words where they appear as typed, otherwise whole words around the fuzzy match. Results show a type label, title, description and an excerpt with `<mark>` highlights (no score). Zola leaves code blocks out of the index. The query is kept in `?q=`. Without JavaScript the same form is a GET form to DuckDuckGo with a hidden `sites` field (the host of `base_url`), with a `no-js` hint and submit input (an `<input type="submit">`, because `minify_html` drops `type="submit"` from a button); `search.mts` cancels the submit.
- Blog posts (`blog-post.html`, `container_class` `post`): copy buttons on code blocks (Heroicons clipboard icons from a `<template>`, announced through a visually hidden `role=status`), a short `:target` highlight when jumping to a heading, reading time, and older/newer post links.
- Table of contents (`nav.toc > details`), one markup for all sizes, switched at `(width >= 1124px)` (about 65rem at the fluid root size; media queries can't use the root size, so it is px, and the same value is in `abstracts/_breakpoints.scss`, `src/table-of-contents.mts` and the inline script in `blog-post.html`):
  - Narrow: a bar that sticks below the site header and shows "Contents · current section". The list opens over the text (absolutely positioned), focuses the current entry, and closes on pick, outside click or Escape. The full-width background and line use `border-image` outset, which neither scrolls nor clips the list.
  - Wide: a sticky sidebar in a second grid column next to the 70ch text (`grid-row: 1 / span 2` so sticky works for the whole post; the other children are placed with `> :not(.toc)`, because a `> *` rule there would outrank `.toc`). The post, nav and footer move left only as far as needed (`clamp()` margin), so it fits from 1124px. Open by default, and the summary collapses it. The current entry is kept in view if the list scrolls.
  - The `<details>` is rendered `open`; the inline script in `blog-post.html` closes it on narrow screens before the first paint. Without JavaScript nothing would close the narrow overlay after a pick, so there (`:root:not([data-js])`) the TOC is a static, open, in-flow list at the top of the post.
  - The section being read gets `aria-current="location"` (bold, link colour and a bar: not colour alone), rAF-throttled. CSS `:target-current` is Chromium-only and not exposed to assistive tech, so this stays in JS.
  - `minify_html` breaks `border-image: none` (it drops the value); use the longhands.
- Themes: light, dark or system (default). The nav has a theme button (Heroicons sun/moon/computer-desktop, after RSS) that opens a `popover` menu anchored below it with CSS anchor positioning; the light palette is deliberately soft (off-white `#f4f4f2`, dark grey `#3a3a3a` text); the choice goes to `localStorage.theme` and sets `data-theme` on `<html>`, which switches `color-scheme`. A tiny classic script in `partials/head.html` applies the saved choice before the first paint (no flash), the `theme-color` metas follow it, and a `storage` listener syncs open tabs. Code blocks follow the theme: Zola renders dual highlighting themes (`github-light-high-contrast` / `github-dark-high-contrast`) as inline `light-dark()` colours, and the CSS overrides the inline `color-scheme` on `<pre>` with `inherit` so the switcher applies to code too.
- Page titles are underlined by four bars that get thinner and lighter downwards and fade out to the right (the `bar()` function in `layout/_page.scss`, background gradients in whole px).
- Site-wide: `/` opens or focuses the search, no smooth scrolling (by request, it feels slow), print styles, and the 404 page suggests a search built from the broken URL.
- Logo and icons: a terminal prompt. The nav logo (`components/logo.html`) is ">th" in JetBrains Mono (real glyph outlines at 22px per em, one cell per character; the chevron in `var(--color-text-muted)`, "th" in `currentColor`) with an underscore cursor in `var(--color-link)`; the viewBox starts at x -13 so the original "th_" coordinates stay as they were, and at y -2 so the ink (y 2 to 18) is centred on the 24px nav icons. `favicon.svg` is the prompt without the letters: a chevron (3-unit stroke) and the blue cursor (10×4, edges on even units) in a circle on a 32 grid. It switches with `prefers-color-scheme` inside the SVG: #3a3a3a circle, #f4f4f2 chevron, #8ec5ff cursor in light mode; #e5e5e5, #262626, #2a62a3 in dark mode. `favicon.ico` is the light-mode version; the PNGs are the chevron and cursor on a full #3a3a3a square. The set follows Evil Martians' "How to Favicon" (the current minimal set): `favicon.ico` (32×32 only, for legacy browsers and tools that fetch `/favicon.ico`; linked with `sizes="32x32"` so Chrome still picks the SVG), `favicon.svg` (modern browsers, dark mode), `apple-touch-icon.png` (180, opaque, iOS rounds the corners) and `site.webmanifest` with `icon-192.png`, `icon-512.png` and `icon-mask.png` (512, mark inside the maskable safe zone) for Android home screens. `icon-512.png` is also the `og:image`. To change them, render the SVG again (e.g. Playwright screenshots, ImageMagick for the ICO).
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

- Originals: `static/photography/DSC*.JPG`. WebP versions: `static/photography/optimized/DSC*.WEBP`. Both are stored in **Git LFS** (see `.gitattributes`), and CI checks out with `lfs: true`.
- The photo list is data in `content/photography/index.md` front matter: `[[extra.photos]]` entries with `file`, `caption` and `year`. `photography.html` renders them in reverse order (newest at the bottom of the file shows first) and maps `X.JPG` to `optimized/X.WEBP` by string replacement. Filenames therefore have to keep the uppercase `.JPG` extension.
- The grid shows 480/960 px WebP thumbnails that Zola makes at build time with `resize_image` (`srcset`/`sizes`, width/height, lazy loading after the first row). Each thumbnail links to the large WebP, so the page works without JavaScript. If the large WebP is missing, the template makes it from the JPG.
- To add a photo: copy the JPG into `static/photography/`, run `./optimize-images.sh` (it skips files that already exist), then append an `[[extra.photos]]` entry.
- Without JavaScript a `no-js` note above the grid says that photos open on their own and the filter is not available.
- A country/year filter (country = the part of `caption` after the last comma) hides non-matching items and is kept in `?country=`/`?year=`. The year select only renders when there is more than one year. There is deliberately no pagination: the thumbnails are lazy-loaded, and pagination would split the filter and lightbox navigation.
- No animations or transitions on the photography page (by request): no fades. Hover/focus on a thumbnail dims it (brightness 0.7) and shows a white expand icon on a translucent dark round chip (no border, by request), so it reads on any photo. The icon is a centred `background` on the `::before` chip, not `content: url()`, which sat on the text baseline and looked off-centre.
- The lightbox is a single modal `<dialog>` filled by `src/lightbox.mts`: prev/next buttons, arrow keys, Escape and backdrop click to close, focus goes back to the photo. The current photo stays until the next one is decoded (whichever of the large photo or the thumbnail is ready first, then the large one), so there are no empty frames; decoded images are cached for the current photo and its neighbours only. Opening `#id` links: a small head script covers the page (`data-opening-photo`) and starts the download before the body loads. `lightbox.mts` sets `data-ready` on the dialog; if it is missing at `load` (module blocked or failed), the head script removes the cover so the page never stays covered. The dialog covers the whole viewport and the photo is as large as fits (`min(100dvw, 100dvh * ratio)`, no margin or frame); the figure is `display: contents`, so the caption and buttons sit at the viewport edges and only overlap the photo where it reaches that edge, and a click beside the photo lands on the dialog and closes it. The gallery width is capped at `--gallery-max` (1440px) so the fluid font size does not stretch it. The nav, title and footer deliberately keep the normal 70ch width there, so nothing shifts when switching pages. Home/End, swipe on touch, an "n of m" position, preloads the neighbours and keeps the photo id in the URL hash (`#00079`), so photos can be linked directly.

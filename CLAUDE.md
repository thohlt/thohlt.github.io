# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Overview

Personal website (thilohohlt.com) built with the [Zola](https://www.getzola.org) static site generator. No JS build step, no package manager, no tests.

## Commands

- `zola serve`: local dev server with live reload
- `zola build`: build into `public/` (gitignored)
- `zola check`: build and validate, including external links (`--skip-external-links` for offline)
- `./optimize-images.sh`: generate the large WebP versions of new photos (needs ImageMagick `magick`). Optional: without it the build makes them from the JPG, which is slower.

The first build after a clean checkout takes about 10 s because Zola makes the gallery thumbnails; they are cached in `static/processed_images/` (gitignored).

## Automation

- `.github/workflows/deploy.yml`: every push to `main` (and once a year on January 1st, for the footer year) builds and publishes to GitHub Pages with `shalzz/zola-deploy-action`. Git LFS objects are cached between runs to save LFS bandwidth.
- `.github/workflows/ci.yml`: on pull requests and pushes, checks internal links, builds, checks every listed photo has its JPG, validates the HTML with html-validate (`.htmlvalidate.json`, standard + a11y presets) and runs Lighthouse CI (`lighthouserc.json`: accessibility, best practices and SEO must be 100, CLS under 0.05).
- `.github/workflows/links.yml`: weekly external link check.
- Dependabot keeps the GitHub Actions up to date.

Keep `ZOLA_VERSION` in the workflows and the deploy action's version in step with the local Zola version (currently 0.23.6).

## Zola 0.23 / Tera v2 constraints

Templates use Tera v2, which is stricter than v1:
- Accessing a field of an undefined variable is an error. `base.html` is rendered for pages, sections and the 404 page, so it uses optional chaining (`page?.title or section?.title or "..."`) instead of `default()`.
- A child template can only override blocks the parent defines, and `{% endblock name %}` must match its opening name.
- `%+` is not a supported date format. Use `%Y-%m-%dT%H:%M:%S%:z` for ISO 8601.

## Architecture

- `templates/base.html` holds the whole page shell (skip link, site header with nav (text links for Blog and Photography; icon links for Search, RSS and the theme button), `<main>` with the page header (title/date) and content, footer) plus the `<head>` meta (canonical, Open Graph, speculation rules). Child templates fill `content` and optionally `head`, `body_scripts`, `title`, `description`, `header` and `container_class`.
- Nav: Blog and Photography are a `ul#site-menu[popover]`. Below 30em it is a menu opened by `.menu-button` (Heroicons bars-3 / x-mark, `popovertarget`, anchored below it; no script). From 30em the CSS shows the popover as a plain inline list and hides the button. The button is marked current when the current page is in the menu. In the open menu the items look like the theme menu (no underline bar; current item bold in link colour).
- Tera v2 has no macros. Reusable pieces are components in `templates/components/` and are called without an import: `{{<icon name="blog"/>}}` (decorative SVG icons, `aria-hidden`; the link or button around it carries the `aria-label`), and `{{<image path="blog/post/file.png" alt="..."/>}}` for content images in Markdown (WebP, width/height, lazy).
- `templates/anchor-link.html` overrides Zola's heading anchor so headings keep their visible text as accessible name.
- CSS is not linked. `sass/style.scss` (with `sass/_reset.scss`) is compiled by Zola (`compile_sass = true`), and `base.html` inlines the result with `load_data(path="style.css")` inside a `<style>` tag. Colours, borders and the nav height are custom properties in `:root`; colours use `light-dark(light, dark)`.
- JavaScript is small inline `<script type="module">` blocks in the templates that need them. No build step.
- `minify_html = true` minifies the output HTML.
- Each content page chooses its template in front matter (`template = "..."`). `content/blog/_index.md` sets `blog.html` for the paginated list (`paginate_by = 3`) and `page_template = "blog-post.html"` for posts.
- Blog posts live in `content/blog/YYYY-MM-DD_slug/index.md` as page bundles, with co-located images. Front matter has `title`, `description`, `authors` and `date`.
- Search: `build_search_index = true` with `index_format = "fuse_json"` writes `search_index.en.json`. `templates/search.html` fetches it on the client and searches it with Fuse.js, self-hosted at `static/js/fuse-<version>.min.mjs` (the `fuse.basic.min.mjs` build from npm; update the file and the two references by hand). Each word of the query is searched on its own (fuzzy) and results must match all words, ranked by total score (the basic Fuse build has no extended search). Highlights mark the query words where they appear as typed, otherwise whole words around the fuzzy match. Results show a type label, title, description and an excerpt with `<mark>` highlights (no score). Zola leaves code blocks out of the index. The query is kept in `?q=`.
- Blog posts (`blog-post.html`, `container_class` `post`): copy buttons on code blocks (Heroicons clipboard icons from a `<template>`, announced through a visually hidden `role=status`), a short `:target` highlight when jumping to a heading, reading time, and older/newer post links.
- Table of contents (`nav.toc > details`), one markup for all sizes, switched at `(width >= 1124px)` (about 65rem at the fluid root size; media queries can't use the root size, so it is px, and the same value is in the template's scripts):
  - Narrow: a bar that sticks below the site header and shows "Contents · current section". The list opens over the text (absolutely positioned), focuses the current entry, and closes on pick, outside click or Escape. The full-width background and line use `border-image` outset, which neither scrolls nor clips the list.
  - Wide: a sticky sidebar in a second grid column next to the 70ch text (`grid-row: 1 / span 2` so sticky works for the whole post; the other children are placed with `> :not(.toc)`, because a `> *` rule there would outrank `.toc`). The post, nav and footer move left only as far as needed (`clamp()` margin), so it fits from 1124px. Open by default (a tiny inline script sets it before the first paint), and the summary collapses it. The current entry is kept in view if the list scrolls.
  - The section being read gets `aria-current="location"` (bold, link colour and a bar: not colour alone), rAF-throttled. CSS `:target-current` is Chromium-only and not exposed to assistive tech, so this stays in JS.
  - `minify_html` breaks `border-image: none` (it drops the value); use the longhands.
- Themes: light, dark or system (default). The nav has a theme button (Heroicons sun/moon/computer-desktop, after RSS) that opens a `popover` menu anchored below it with CSS anchor positioning; the light palette is deliberately soft (off-white `#f4f4f2`, dark grey `#3a3a3a` text); the choice goes to `localStorage.theme` and sets `data-theme` on `<html>`, which switches `color-scheme`. A tiny classic script in `<head>` applies the saved choice before the first paint (no flash), the `theme-color` metas follow it, and a `storage` listener syncs open tabs. Code blocks follow the theme: Zola renders dual highlighting themes (`github-light-high-contrast` / `github-dark-high-contrast`) as inline `light-dark()` colours, and the CSS overrides the inline `color-scheme` on `<pre>` with `inherit` so the switcher applies to code too.
- Site-wide: `/` opens or focuses the search, no smooth scrolling (by request, it feels slow), print styles, and the 404 page suggests a search built from the broken URL.
- RSS goes to `rss.xml`, using `title`/`description` from `zola.toml`.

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
- A country/year filter (country = the part of `caption` after the last comma) hides non-matching items and is kept in `?country=`/`?year=`. The year select only renders when there is more than one year. There is deliberately no pagination: the thumbnails are lazy-loaded, and pagination would split the filter and lightbox navigation.
- No animations or transitions on the photography page (by request): no fades. Hover/focus on a thumbnail dims it (brightness 0.7) and shows a white expand icon on a translucent dark round chip (no border, by request), so it reads on any photo.
- The lightbox is a single modal `<dialog>` filled by an inline module script: prev/next buttons, arrow keys, Escape and backdrop click to close, focus goes back to the photo. The current photo stays until the next one is decoded (whichever of the large photo or the thumbnail is ready first, then the large one), so there are no empty frames; decoded images are cached for the current photo and its neighbours only. Opening `#id` links: a small head script covers the page (`data-opening-photo`) and starts the download before the body loads. The gallery width is capped at `--gallery-max` (1440px) so the fluid font size does not stretch it The nav, title and footer deliberately keep the normal 70ch width there, so nothing shifts when switching pages. Home/End, swipe on touch, an "n of m" position, preloads the neighbours and keeps the photo id in the URL hash (`#00079`), so photos can be linked directly.

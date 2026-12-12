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

- `templates/base.html` holds the whole page shell (skip link, site header with nav, `<main>` with the page header (title/date) and content, footer) plus the `<head>` meta (canonical, Open Graph, speculation rules). Child templates fill `content` and optionally `head`, `body_scripts`, `title`, `description`, `header` and `container_class`.
- Tera v2 has no macros. Reusable pieces are components in `templates/components/` and are called without an import: `{{<icon name="blog"/>}}` (decorative SVG icons, `aria-hidden`; the link or button around it carries the `aria-label`), and `{{<image path="blog/post/file.png" alt="..."/>}}` for content images in Markdown (WebP, width/height, lazy).
- `templates/anchor-link.html` overrides Zola's heading anchor so headings keep their visible text as accessible name.
- CSS is not linked. `sass/style.scss` (with `sass/_reset.scss`) is compiled by Zola (`compile_sass = true`), and `base.html` inlines the result with `load_data(path="style.css")` inside a `<style>` tag. The site is dark only (`color-scheme: dark`). Colours, borders and the nav height are custom properties in `:root`.
- JavaScript is small inline `<script type="module">` blocks in the templates that need them. No build step.
- `minify_html = true` minifies the output HTML.
- Each content page chooses its template in front matter (`template = "..."`). `content/blog/_index.md` sets `blog.html` for the paginated list (`paginate_by = 3`) and `page_template = "blog-post.html"` for posts.
- Blog posts live in `content/blog/YYYY-MM-DD_slug/index.md` as page bundles, with co-located images. Front matter has `title`, `description`, `authors` and `date`.
- Search: `build_search_index = true` with `index_format = "fuse_json"` writes `search_index.en.json`. `templates/search.html` fetches it on the client and searches it with Fuse.js, self-hosted at `static/js/fuse-<version>.min.mjs` (the `fuse.basic.min.mjs` build from npm; update the file and the two references by hand). The query is kept in `?q=`.
- RSS goes to `rss.xml`, using `title`/`description` from `zola.toml`.

### Photography gallery

- Originals: `static/photography/DSC*.JPG`. WebP versions: `static/photography/optimized/DSC*.WEBP`. Both are stored in **Git LFS** (see `.gitattributes`), and CI checks out with `lfs: true`.
- The photo list is data in `content/photography/index.md` front matter: `[[extra.photos]]` entries with `file`, `caption` and `year`. `photography.html` renders them in reverse order (newest at the bottom of the file shows first) and maps `X.JPG` to `optimized/X.WEBP` by string replacement. Filenames therefore have to keep the uppercase `.JPG` extension.
- The grid shows 480/960 px WebP thumbnails that Zola makes at build time with `resize_image` (`srcset`/`sizes`, width/height, lazy loading after the first row). Each thumbnail links to the large WebP, so the page works without JavaScript. If the large WebP is missing, the template makes it from the JPG.
- To add a photo: copy the JPG into `static/photography/`, run `./optimize-images.sh` (it skips files that already exist), then append an `[[extra.photos]]` entry.
- The lightbox is a single modal `<dialog>` filled by an inline module script: prev/next buttons, arrow keys, Escape and backdrop click to close, focus goes back to the photo. It shows the cached thumbnail until the large photo loads, preloads the neighbours and keeps the photo id in the URL hash (`#00079`), so photos can be linked directly.

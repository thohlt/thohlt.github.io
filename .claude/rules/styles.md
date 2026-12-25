---
paths:
  - "sass/**"
  - "templates/components/image.html"
---

# Styles

- `style.scss` lists the partials in cascade order; print comes last so it wins. `abstracts/` outputs nothing.
- Colors, sizes and fonts are custom properties in `base/_tokens.scss`. A new color needs a light and a dark value in `$colors`, which also feeds the fallback for browsers without `light-dark()`. Text contrast is at least 4.5:1, in marks 5.5:1.
- grass prints Sass variables inside `clamp()` literally: write `#{$name}`.
- Sizes are in rem and ch, because the root font size grows with the screen. Lines are in whole px: browsers round borders down, and a fraction leaves gaps.
- Icons are masks or centered backgrounds, not `content: url()`, which sits on the text baseline.
- At the edge of the window or in a scrolling box, focus frames go inside (`outline-offset: -2px`), or they are cut off.
- Use logical properties (`margin-inline`, `inset-block-start`).

## Animations

- Large areas animate only `transform`, `opacity` and discrete properties. Small ones (a link, the drawing in the header) may also change colors or strokes. `motion.spec.mjs` checks this. Answers to an action take at most 0.25s. Everything is inside `prefers-reduced-motion: no-preference`.
- `_feedback.scss` animates hover and press for all links and buttons, but not the arrows of the photo viewer.
- Browsers without a feature skip the animation. Nothing may depend on one having run.
- A page that Chrome prerenders plays its CSS animations before anyone sees them. The typewriter and the drawings wait for `prerenderingchange` (`data-prerendering`).
- `@starting-style` also applies when a page loads, so it leaves out what is open from the start.
- Firefox applies the `@starting-style` of a `::backdrop` again when its transition is switched on later, so `data-opened-by-link` stays until the viewer closes.
- If the title of the home page changes, `$letter-ends` in `_typewriter.scss` needs new values.

## Fallbacks for older browsers

- A declaration with `var()` cannot fall back by repeating it, because custom properties accept any value. Use `@supports`.
- `:has()` is missing in supported browsers: use a class or attribute, such as `has-toc` or `data-lightbox-open`.
- `-webkit-mask` goes next to `mask`. `::backdrop` does not inherit custom properties before Chrome 122.
- Safari 26.0 stretches a popover placed with `position-area`: the theme menu uses `anchor()` insets.
- Safari paints an inline box outside a smaller mask solid, so the external link icon's mask covers the whole box.

## Safe areas

`viewport-fit=cover` lets the page reach under notches and Android's gesture bar. `--gutter` keeps the content out of the sides, the footer adds the bottom inset. Anything fixed to an edge needs the same.

## Images in posts

- They are lossless WebP, because compression and repeated scaling blur the small text in screenshots.
- From 1800px viewport width the column is 907px wide, and `image.html` and `_post-image.scss` give one image pixel per screen pixel at 100%, 125% and 150%. Change both together, also when the column width changes.
- Add no sizes just above the displayed width: browsers blur those more than clearly larger ones.

---
paths:
  - "sass/**"
  - "templates/components/image.html"
---

# Styles

- `style.scss` has what every page needs, in cascade order. The other files next to it (`post`, `viewer`, `gallery`…) are for the pages that name them in the block `styles`, and `print` always comes last so it wins. `installed.css` is a file of its own, for the installed app only. That keeps most pages below 14 KB, which arrive in the first round trip. `styles.spec.ts` finds missing files. `abstracts/` outputs nothing.
- Colors, sizes and fonts are custom properties in `base/_tokens.scss`. A new color needs a light and a dark value in `$colors`, which also feeds the fallback for browsers without `light-dark()`. Text contrast is at least 4.5:1, in marks 5.5:1.
- grass prints Sass variables inside `clamp()` literally: write `#{$name}`.
- Sizes are in rem and ch, because the root font size grows with the screen. Lines are in whole px: browsers round borders down, and a fraction leaves gaps.
- Icons are masks or centered backgrounds, not `content: url()`, which sits on the text baseline.
- Highlights under the pointer go through the mixin `hover`: touch screens keep `:hover` on what was tapped last.
- At the edge of the window or in a scrolling box, focus frames go inside (`outline-offset: -2px`), or they are cut off.
- Use logical properties (`margin-inline`, `inset-block-start`).

## Animations

- Large areas animate only `transform`, `opacity` and discrete properties. Small ones (a link, a drawing, the contents) may also change colors, strokes or their clip path. `motion.spec.ts` checks this. Everything is inside `prefers-reduced-motion: no-preference`.
- The curves are in `_tokens.scss`. Answers to an action are 90% done within 0.15s and end within 0.4s: the curves start fast and land softly, so a longer time does not feel slower. What closes takes less time than what opens. No curve overshoots on large areas.
- `ease-in-out` or plain fades only where nothing moves: pages, themes, highlights. The first stroke of a header drawing keeps `ease-out`, because the title line arrives there at speed.
- `_feedback.scss` animates hover and press for all links and buttons.
- Firefox and Safari have no `overlay`, so a transition of a closing dialog or popover is cut off. The viewer closes after its animation (`data-closing`), and the theme menu plays one after it left the top layer.
- Browsers without a feature skip the animation. Nothing may depend on one having run.
- A page that Chrome prerenders plays its CSS animations before anyone sees them. The drawings wait for `prerenderingchange` (`data-prerendering`).
- `@starting-style` also applies when a page loads, so it leaves out what is open from the start.
- Firefox applies the `@starting-style` of a `::backdrop` again when its transition is switched on later, so `data-opened-by-link` stays until the viewer closes.
- `transform: rotate()` turns an element away from the pointer at its edge. `askew` and the links to other posts hold the hover with a pseudo-element that stays in place.
- Chrome moves a transitioned `transform` as a bitmap, which blurs thin lines. Icons in links and buttons are turned with `--tilt` and `--size` instead, which are registered and drawn anew for each frame.
- The small drawings beside headings have two animations at once, by time and by scrolling. The one that is behind decides, so nothing jumps.

## Hand-drawn details

- `abstracts/_pen.scss` has the pen strokes (underlines, circle, bar), as masks in the link color. A heading gets its underline by the length of its id (`data-pen`), from one list if it is odd in the order and from another if it is even. `abstracts/_print.scss` has the white frame and the tilt of photos.
- The slope above the footer climbs by a share of the width (`--steepness`), because CSS in older browsers cannot divide two lengths. That way the trees and the flag find their height at any width: percentages of a margin refer to the width, too.
- The tilt is on the list item, not on the link, so the viewer can read it and the link's frame and icon turn with it.

## Fallbacks for older browsers

- A declaration with `var()` cannot fall back by repeating it, because custom properties accept any value. Use `@supports`.
- `float: inline-end` is missing before Chrome 118: use `right`.
- `:has()` is missing in supported browsers: use a class or attribute, such as `has-toc` or `data-lightbox-open`.
- `-webkit-mask` goes next to `mask`. `::backdrop` does not inherit custom properties before Chrome 122.
- Safari 26.0 stretches a popover placed with `position-area`: the theme menu uses `anchor()` insets.
- Safari paints an inline box outside a smaller mask solid, so the external link icon's mask covers the whole box.

## Safe areas

`viewport-fit=cover` lets the page reach under notches and Android's gesture bar. `--gutter` keeps the content out of the sides, the footer adds the bottom inset. Anything fixed to an edge needs the same.

## Images in posts

- They are lossless WebP, because compression and repeated scaling blur the small text in screenshots.
- From 1800px viewport width the column is 907px wide, and `image.html` and `_post-image.scss` give one image pixel per screen pixel at 100%, 125% and 150%. Change both together, also when the column width changes.
- Smaller sizes for phones would be larger files: scaling blurs the flat areas that lossless compression needs.
- Add no sizes just above the displayed width: browsers blur those more than clearly larger ones.

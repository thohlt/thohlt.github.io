---
paths:
  - "ts/js/theme-switcher.mts"
  - "templates/partials/**"
  - "sass/base/_tokens.scss"
  - "sass/layout/_site-header.scss"
  - "ts/js/choice-menu.mts"
  - "sass/components/_choice-menu.scss"
---

# Theme and header

- The choice is in `localStorage.theme` and `data-theme` on `<html>`, which sets `color-scheme`. "System" stores nothing. A script in `head.html` applies it before the first paint; the `theme-color` metas and other tabs follow.
- Code blocks carry both highlighting themes as inline `light-dark()`; `<pre>` inherits `color-scheme` so the switch applies there too.
- The menu is a `hidden` element below its button, shared with the filters of the photos (`choice-menu.mts`, `_choice-menu.scss`). Once anchor positioning and `popover` are widely available, they can replace the script.
- The header links come from `menu_items` in `site-header.html`. Below 48em they show icons, and the hidden label stays the accessible name. In the installed app they are a bar with names at the lower edge there (`installed.scss`).

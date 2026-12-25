---
paths:
  - "static/fonts/**"
  - "static/*.{svg,png,ico,webmanifest}"
  - "sass/base/_fonts.scss"
  - "templates/components/logo.html"
  - "templates/components/icon.html"
---

# Icons and fonts

- Interface icons are Heroicons, hidden from screen readers. The link or button around them has the name.
- The logo is ">th_" in JetBrains Mono, as outlines at 22px per em. The favicon is the prompt and its blue cursor on a 32 unit grid with even edges, and switches with `prefers-color-scheme` inside the SVG.
- The set follows Evil Martians' "How to Favicon": `favicon.ico` (32px), `favicon.svg`, `apple-touch-icon.png` (180, opaque), `icon-192.png`, `icon-512.png` (also `og:image`) and `icon-mask.png` (512, inside the safe zone). To change them, render the SVG again in every size.
- Fonts are Atkinson Hyperlegible Next (made for legibility) and JetBrains Mono (has the box-drawing characters), under the Open Font License, with the license files next to them. `_fonts.scss` has a fallback with matching metrics, so the text does not shift.
- They are cut down with fontTools (`pip install fonttools brotli`) from the variable TTFs in [google/fonts](https://github.com/google/fonts). If a post needs other characters, add them to `U` and run it again:

```sh
U="U+0020-007E,U+00A0-00FF,U+0131,U+0152-0153,U+02C6,U+02DA,U+02DC,U+2000-206F,U+20AC,U+2122,U+2190-2193,U+2212,U+2248,U+FFFD"
fonttools varLib.instancer "AtkinsonHyperlegibleNext[wght].ttf" wght=400:700 -o next.ttf
fonttools varLib.instancer "AtkinsonHyperlegibleNext-Italic[wght].ttf" wght=400:700 -o next-italic.ttf
fonttools varLib.instancer "JetBrainsMono[wght].ttf" wght=400 -o mono.ttf
pyftsubset next.ttf --unicodes="$U" --flavor=woff2 --layout-features='kern,liga,calt,ccmp,locl,mark,mkmk' --output-file=atkinson-hyperlegible-next.woff2
pyftsubset next-italic.ttf --unicodes="$U" --flavor=woff2 --layout-features='kern,liga,calt,ccmp,locl,mark,mkmk' --output-file=atkinson-hyperlegible-next-italic.woff2
pyftsubset mono.ttf --unicodes="$U,U+2500-257F" --flavor=woff2 --layout-features='kern,ccmp,locl,mark,mkmk' --output-file=jetbrains-mono.woff2
```

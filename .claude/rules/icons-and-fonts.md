---
paths:
  - "static/fonts/**"
  - "static/*.{svg,png,ico,webmanifest}"
  - "static/app/**"
  - "sass/base/_fonts.scss"
  - "templates/components/logo.html"
  - "templates/components/icon.html"
---

# Icons and fonts

- Interface icons are Heroicons, hidden from screen readers. The link or button around them has the name.
- The logo is ">th_" in JetBrains Mono, as outlines at 22px per em. The favicon is the prompt and its blue cursor on a 32 unit grid with even edges, and switches with `prefers-color-scheme` inside the SVG.
- The set follows Evil Martians' "How to Favicon": `favicon.ico` (32px), `favicon.svg`, `apple-touch-icon.png` (180, opaque), `icon-192.png`, `icon-512.png` (also `og:image`) and `icon-mask.png` (512, inside the safe zone). To change them, render the SVG again in every size.
- `tests/app-images.ts` makes the screenshots and the icons of the shortcuts that the manifest names. Browsers show the screenshots before the installation, so run it when the home page, the blog or the gallery look different.
- Fonts are Atkinson Hyperlegible Next (made for legibility) and JetBrains Mono (has the box-drawing characters), under the Open Font License, with the license files next to them. `_fonts.scss` has a fallback with matching metrics, so the text does not shift.
- No preload for them: from the second page on, Firefox has the font in memory and warns that the preload was not used (bug 1777193). Without it, Chrome shows the first text about 0.15s earlier on a slow phone, and the largest photo 0.1s later.
- They are cut down with fontTools (`pip install fonttools brotli`) from the variable TTFs in [google/fonts](https://github.com/google/fonts). Atkinson is split in two files, so the one every page loads stays small: `basic` has what the site uses (also U+2060 of the external link icon and U+2022, with which Safari draws list bullets), `more` the rest of Western Europe. If the site needs another character, move it from `MORE` to `BASIC`, here and in `_fonts.scss`, and run it again:

```sh
BASIC="U+0020-007E,U+00A0,U+00A7,U+00A9,U+00AB,U+00B0,U+00B7,U+00BB,U+00C4,U+00D6-00D7,U+00DC,U+00DF,U+00E4,U+00E9,U+00F6,U+00FC,U+2010,U+2013-2014,U+2018-201A,U+201C-201E,U+2022,U+2026,U+2060,U+20AC,U+2190-2193"
MORE="U+00A1-00A6,U+00A8,U+00AA,U+00AC-00AF,U+00B1-00B6,U+00B8-00BA,U+00BC-00C3,U+00C5-00D5,U+00D8-00DB,U+00DD-00DE,U+00E0-00E3,U+00E5-00E8,U+00EA-00F5,U+00F7-00FB,U+00FD-00FF,U+0131,U+0152-0153,U+02C6,U+02DA,U+02DC,U+2000-200F,U+2011-2012,U+2015-2017,U+201B,U+201F-2021,U+2023-2025,U+2027-205F,U+2061-206F,U+2122,U+2212,U+2248,U+FFFD"
FEATURES="kern,liga,calt,ccmp,locl,mark,mkmk"
fonttools varLib.instancer "AtkinsonHyperlegibleNext[wght].ttf" wght=400:700 -o next.ttf
fonttools varLib.instancer "AtkinsonHyperlegibleNext-Italic[wght].ttf" wght=400:700 -o next-italic.ttf
fonttools varLib.instancer "JetBrainsMono[wght].ttf" wght=400 -o mono.ttf
for font in next next-italic; do
  pyftsubset $font.ttf --unicodes="$BASIC" --flavor=woff2 --layout-features="$FEATURES" --output-file=atkinson-hyperlegible-$font-basic.woff2
  pyftsubset $font.ttf --unicodes="$MORE" --flavor=woff2 --layout-features="$FEATURES" --output-file=atkinson-hyperlegible-$font-more.woff2
done
pyftsubset mono.ttf --unicodes="$BASIC,$MORE,U+2500-257F" --flavor=woff2 --layout-features='kern,ccmp,locl,mark,mkmk' --output-file=jetbrains-mono.woff2
```

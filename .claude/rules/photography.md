---
paths:
  - "content/photography/**"
  - "static/photography/**"
  - "templates/photography.html"
  - "templates/components/lightbox.html"
  - "static/js/lightbox.mjs"
  - "static/js/gallery-filter.mjs"
  - "templates/components/filter.html"
  - "static/js/motion.mjs"
  - "sass/components/_gallery.scss"
  - "sass/components/_lightbox.scss"
  - "optimize-images.sh"
---

# Photos and the viewer

## Files

- Add a photo: copy the JPG to `static/photography/`, run `./optimize-images.sh`, append an `[[extra.photos]]` entry to `content/photography/index.md`. The last entry shows first. The extension stays uppercase `.JPG`.
- Originals and WebPs are in Git LFS. The originals are not published (Pages allows 1 GB); the viewer links to them on `media.githubusercontent.com`, which shows them in the browser (raw links and release assets would download). That works once the commit is on `main`, and each view counts against 10 GiB of free LFS bandwidth a month.
- Country is the part of `caption` after the last comma.

## Filter (`gallery-filter.mjs`)

- The choices submit the form until the module runs, so an early pick arrives in the address and is not lost.
- Without anchor positioning the menu is placed from the page while it is in the top layer, and from `.filter` while it fades out or where there are no popovers.

## Viewer (`lightbox.mjs`, also for images in posts)

- The current photo stays until the next one is decoded, so there is never an empty frame. Only the neighbors are preloaded.
- `data-controls` is decided for the widest photo of the set, so the buttons stay put while paging: `side` if the arrows fit beside it, else `below` in a bar, and the photo shrinks by its height.
- A photo grows from its thumbnail and shrinks back to it, with the time and the curve the CSS gives the dialog's fade (0 with reduced motion). Closing goes through `close()`, which closes the dialog only after that. A linked photo is there at once, because the page is covered until then.
- While paging there are two images in the figure for a moment. The one on its way out has the class `leaving` and comes second, so `figure img` finds the current one and the caption stays on top.
- Closing brings the photo to the middle of the page, except if it is the one that was opened and is in full view.
- Swiping sets `--drag`, which moves the photo with the finger. The animations start from there. A photo caught while it still slides goes on from where it is (`catchPhoto`), and its fade goes on.
- The figure is `display: contents`, so a click beside the photo lands on the dialog and closes it.
- Links to `#id`: a script in the head covers the page until the photo is ready, and uncovers it if the module did not load.
- In posts there is no caption and no address change, and images are never shown larger than their own pixels, except with the zoom button.
- After a drag it did not scroll, Chrome on Android drops the next tap. So one-finger `touchmove`s are canceled, unless the photo is zoomed. Reproduce it with `Input.dispatchTouchEvent`; `synthesizeTapGesture` gives no click in headless.
- Everything at an edge pads its content out of the safe area. The bar's distance from the bottom is `--gap`, up to 1rem if the widest photo leaves room.
- `--safe-*` and `--control` are registered with `@property` so the script can read them in px; without it, `lightbox.mjs` converts `rem`.

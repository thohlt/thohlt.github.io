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
  - "private-photos/**"
  - "static/js/private-photos.mjs"
  - "templates/components/private_photos.html"
---

# Photos and the viewer

## Files

- Add a photo: copy the JPG to `static/photography/`, run `./optimize-images.sh`, append an `[[extra.photos]]` entry to `content/photography/index.md`. The last entry shows first. The extension stays uppercase `.JPG`.
- Originals and WebPs are in Git LFS. The originals are not published (Pages allows 1 GB); the viewer links to them on `media.githubusercontent.com`, which shows them in the browser (raw links and release assets would download). That works once the commit is on `main`, and each view counts against 10 GiB of free LFS bandwidth a month.
- `optimize-images.sh` stays, although Zola could do the same: the build would need all originals then, over 900 MB, and each pull counts against that bandwidth.
- Zola makes the thumbnails (AVIF, and one WebP for older browsers) and the 1600px version for the viewer from the large WebP. AVIF takes about a second per photo, so the first build takes two minutes; after that they are in `static/processed_images/`.
- Country is the part of `caption` after the last comma.

## Private photos (`private-photos/`, `private-photos.mjs`)

- They live in the private repository `thohlt/private-photos`, as `photos/<year>/<place>/<file>`, next to `people.md` with a link per person. Never add one to this repository, not even encrypted: its history is public and stays.
- The deploy encrypts them into `public/photography/private/`: two sizes per photo, and one list per person, named after and encrypted with a key derived from theirs. A new or removed person changes the key of all photos. The same input gives the same files, so `gh-pages` does not grow with each deploy.
- There is no password hashing, because the keys are 128 random bits. Never allow keys that people choose: anyone can download the files and guess.
- The key in the address comes after `#`, so it is never sent to GitHub, and the script removes it from there at once.
- `lightbox.mjs` calls `decryptPhoto` on the links that have it. `gallery-filter.mjs` reads the photos again on `photoschange`.
- Safari deletes the saved key after seven days without a visit. The personal link works again.

## Filter (`gallery-filter.mjs`)

- The choices submit the form until the module runs, so an early pick arrives in the address and is not lost.
- Without anchor positioning the menu is placed from the page while it is in the top layer, and from `.filter` while it fades out or where there are no popovers.

## Viewer (`lightbox.mjs`, also for images in posts)

- The current photo stays until the next one is decoded, so there is never an empty frame. Only the neighbors are preloaded.
- The link has both sizes for the viewer in `data-srcset`, and the browser takes one by `data-sizes`. Zooming with two fingers raises `sizes`, which loads the larger file. They are WebP, because with AVIF the first build would take three minutes more for 17% smaller files.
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

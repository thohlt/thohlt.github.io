---
paths:
  - "content/photos/**"
  - "static/photography/**"
  - "templates/photos.html"
  - "templates/components/lightbox.html"
  - "ts/js/lightbox.mts"
  - "ts/js/gallery-filter.mts"
  - "templates/components/filter.html"
  - "ts/js/motion.mts"
  - "sass/components/_gallery.scss"
  - "sass/components/_lightbox.scss"
  - "optimize-images.sh"
  - "private-photos/**"
  - "ts/js/private-photos.mts"
  - "ts/js/video-player.mts"
  - "ts/js/public-videos.mts"
  - "ts/js/release-files.mts"
  - "photo-tools.sh"
  - "videos.sh"
  - "ts/js/photo-key.mts"
  - "templates/components/private_photos.html"
---

# Photos and the viewer

## Files

- Add a photo: copy the JPG to `static/photography/`, run `./optimize-images.sh`, append an `[[extra.photos]]` entry to `content/photos/index.md`. The last entry shows first. The extension stays uppercase `.JPG`.
- Add a video: `./videos.sh add 00012.MTS`, then append the entry that it prints. `./videos.sh remove 00012` deletes one. The files are in the release `public-videos`, because LFS and Pages have too little room and traffic for videos. The browser loads the same pieces as of a private video, only not encrypted: GitHub calls every file of a release `application/octet-stream`, which Safari does not play. Without JavaScript, the link downloads the whole video (`-web.mp4`). The original is public too, so the script refuses one that says where it was recorded.
- The page was `/photography/` until December 2026. That address leads to `/photos/` and keeps the filter and the photo (`templates/internal/alias.html`, and `ts/sw.ts` without a connection). The files stay in `static/photography/` and `/photography/private/`: links to single photos, the copies on devices and `manage.sh` use these addresses.
- Originals and WebPs are in Git LFS. The originals are not published (Pages allows 1 GB); the viewer links to them on `media.githubusercontent.com`, which shows them in the browser (raw links and release assets would download). That works once the commit is on `main`, and each view counts against 10 GiB of free LFS bandwidth a month.
- `optimize-images.sh` stays, although Zola could do the same: the build would need all originals then, over 900 MB, and each pull counts against that bandwidth.
- Zola makes the thumbnails (AVIF) and the 1600px version for the viewer from the large WebP. AVIF takes about a second per photo, so the first build takes two minutes; after that they are in `static/processed_images/`.
- Country is the part of `caption` after the last comma.

## Grid (`_gallery.scss`)

- Every photo keeps its own shape and the width of its column, by Thilo's wish, and a photo that a filter leaves alone stays in its cell. That is why the columns are counted by hand: `auto-fit` would stretch a few photos over the page.
- `display: grid-lanes` does this in one line, but only Safari has it (December 2026). Until it is widely available, each photo spans as many of the low rows as its `--ratio` needs, which everything in the grid must have. Columns (`columns: 3`) would break the order from left to right.
- Firefox has at most 10,000 rows in a grid, which is enough for about 800 landscape photos in two columns.

## Private photos (`private-photos/`, `private-photos.mts`)

- `private-photos/README.md` describes the use and what it protects against. Thilo's computer encrypts them (`manage.sh`), so GitHub, the workflows and their logs never see a photo, name or key.
- The encrypted smaller versions are in tar files in the release `private-photos`, never in Git: GitHub serves old commits forever, also those of a replaced branch, so a removed person could still open the photos from before. That is also why the deploy uses the Pages artifact and no `gh-pages` branch.
- `manage.sh` writes the format and `private-photos.mts` reads it, and `tests/sealing.ts` does both for the tests: change them together. After a change, nobody sees the private photos until Thilo publishes again. A file keeps its random secret and name until someone is removed, so that publishing one photo does not encrypt and upload all of them again. Only the list of photos is new each time.
- There is no password hashing, because a key has 512 random bits. Never allow keys that people choose: anyone can download the files and guess. The checksum only finds typos.
- While a key is typed, the page says only whether its form is right, by Thilo's wish. Typos and access are checked after submitting, and only a key that works is shown in green.
- Each publication puts its new photos into one archive, because GitHub limits uploads to 500 an hour and files to 1,000 per release. `private-photos.tar` has only the list and is uploaded last, so a deploy in between never finds a list that names missing photos. `index.json` names the archives, and `deploy.yml` takes only those: `manage.sh` knows by that file that nothing older is live. If a photo is deleted, its archive goes, and the others from there move to a new one.
- `smaller/` on his computer keeps the smaller versions unencrypted, because making them takes most of the time. The names there and in `website.json` end with a checksum of the functions that make and encrypt them, so a change to those renews everything by itself.
- `manage.sh` waits until the new files are live, because a failed deploy would leave a removed person their access. Then it deletes the artifacts of the old deploys.
- The filter leaves places and years out of the address that only private photos have, because GitHub sees the address.
- No public-key methods, so there is nothing for ML-KEM to replace: AES-256 and SHA-512 already withstand quantum computers.
- The browser saves the key as a `CryptoKey` that no script can read, in IndexedDB. `private-photos` in the local storage says that there is one, and where the photos will stand.
- The page never waits for the private photos. A script after the gallery puts empty places (`.gallery-place`) where they were on the last visit, before the first paint, and `private-photos.mts` fills them. Only after a new publication do the photos move. A script in the head asks for `index.json` early (`window.privateIndex`).
- The tool is a shell script by Thilo's wish. `openssl enc` cannot do AES-GCM, so it is AES-256-CBC, then HMAC-SHA-512. Secrets go to commands through pipes or the environment, never as options, which other users of the computer can see.
- There are no personal links with the key, by Thilo's wish: an address is too easily shared.
- The original is the unchanged file. It opens as a `blob:` address in the same tab, like the public ones. Each is an encrypted file in the release `private-originals`. Thilo wants no history, room for hundreds and everything on GitHub, which rules out Git, LFS (never deletes) and Pages (1 GB). `originals.json` on his computer remembers names and secrets, so each is uploaded once. `website.json` does the same for the smaller versions. They are replaced after the website is live: removing someone must not wait for gigabytes, and old and new ones together could exceed the 1,000 files.
- GitHub sends no CORS header for release files, but no `nosniff` either, so they load as scripts. `manage.sh` writes `original("<Base64>")`, and `/original-frame/` runs it in a sandboxed frame without an origin. That page refuses to work outside such a frame, or it could run foreign code on this domain. If GitHub changes its headers, only the link "Original" breaks. A script shows no progress.
- Videos: `photo-tools.sh` converts them for `manage.sh` and `videos.sh`. A change to its functions makes `manage.sh` encrypt everything again. It converts them to H.264 and AAC, which every browser plays, and cuts them into pieces of 8 seconds. Each piece starts with the header of the video, so it can be played on its own. `tests/video/` has such pieces: make them again when the options of FFmpeg change, because WebKit is picky about them. Test a change with the newest FFmpeg, too: Thilo has it from Arch Linux, and 9.1 cuts the sound at another place than 8.0 with `-shortest`. Private ones are in `private-originals` as scripts, like the originals, because the website has only 1 GB. `video-player.mts` feeds them to a `MediaSource`, and on the iPhone, which lacks it, to a `ManagedMediaSource`. It keeps only 30 seconds or so in memory, so the length does not matter.
- The original of a video is cut into parts of 64 MB, because a phone has to decrypt each in memory. The browser puts them together and saves the file. That Thilo wants it published, too, is his decision.
- In `originals.json`, the ID of a piece or part ends with its number, so an interrupted upload goes on with the missing ones.
- `lightbox.mts` calls `decryptPhoto` on the links that have it. It takes `medium` or `large` by the same rule as `data-sizes`, because a `srcset` cannot decrypt. `gallery-filter.mts` reads the photos again on `photoschange`, and shows the filter for public and private ones only then.
- Safari deletes the saved key after seven days of use without a visit. The key works again.

## Filter (`gallery-filter.mts`)

- `photo-filters` in the local storage has the last choice. A script after the gallery applies it before the first paint. A link with other filters wins without replacing it, and a linked photo is always shown. What only private photos have is missing in the address, so that alone does not make it a link from someone else. Removing the key removes these choices.
- The choices submit the form until the module runs, so an early pick arrives in the address and is not lost.
- The menus open before the module runs, too: `inline/photos-gallery.ts` does it until the module stops the event.
- On phones two filters stand side by side, and the menu of the right one is aligned with its right edge.

## Viewer (`lightbox.mts`, also for images in posts)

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

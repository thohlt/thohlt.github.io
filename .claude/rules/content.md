---
paths:
  - "content/**"
---

# Content

- A post is a folder `content/blog/YYYY-MM-DD_slug/` with `index.md` and its images. The date in the folder name is not part of the address.

```toml
+++
title = ""
description = ""
authors = ["Thilo Hohlt"]
date = 2026-12-13
draft = true
+++
```

- The description is unique, 50 to 160 characters, and says what the reader gets. Search engines show it.
- Drafts live on `main` with `draft = true` and are left out of the whole build. They may be unfinished: only published posts are checked for a complete front matter and American English. The repository is public, so they can be read on GitHub. To publish, remove `draft` and set `date`: a future date is published at once.
- Never change the address of a published post without a redirect (`aliases`).
- Images: `{{<image path="blog/YYYY-MM-DD_slug/file.png" alt="..."/>}}`. The alt text says what the image shows in this context. Take screenshots as large as possible, 1814px wide or more, and run `./optimize-images.sh`: its lossless WebPs are less than half as large as those of the build.
- `<mark>` highlights in yellow, `<mark class="orange">` (red, pink, purple, blue, teal, green) in another color.
- The home page shows the newest post and the last three photos of the gallery by itself.
- On Uses and Favorites every `##` heading has a small drawing: `{{<sketch name="camera"/>}}` on the line before it. A new heading needs a new drawing in `sketch.html`.
- Headings start at `##`, skip no level, and make sense in the table of contents. Link text says where it leads.
- Keep Thilo's voice. Do not rewrite text beyond what was asked.
- The privacy policy describes what the site really does. Update it, and its date, together with the site.

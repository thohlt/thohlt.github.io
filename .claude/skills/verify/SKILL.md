---
name: verify
description: Build the site, run the browser tests and look at the changed pages. Use before every commit that touches the site, its tests or workflows, and whenever asked whether something works.
---

# Verify a change

Zola is at the version in `ZOLA_VERSION` in `.github/actions/setup-zola/action.yml`. If it is missing, get it from its GitHub release, as that action does.

## 1. Build and test

```sh
git lfs pull --include="static/photography/optimized/*"   # once per clone, about 45 MB of metered bandwidth
./build-scripts.mts
zola check --skip-external-links
zola build --base-url http://localhost:8080
npm ci --prefix tests
npm run lint --prefix tests       # types too
npm run html --prefix tests
npm run coverage --prefix tests   # tests that use the scripts, and whether they call every function in ts/js
npm run test:files --prefix tests # all other tests
```

- `ENGINES=chromium npm test --prefix tests` runs one engine (`chromium`, `firefox`, `webkit`; comma-separated). Add `-- theme` to run one file, or `-- -g "part of a name"` to run one test.
- For shell scripts and workflows, also run `shellcheck` and `actionlint` (`ci.yml` has the version).
- If a browser is missing, run `npx playwright install firefox webkit` in `tests/`. If the download is blocked, run the engines you have; the pull request's checks run all of them. Wait for those before calling the work done.
- For layout, CSS or script changes, also run `ENGINES=chromium,firefox tests/old-browsers.sh v1.46.1-jammy` (Chrome 128, Firefox 128), and with `ENGINES=webkit` `v1.51.1-noble` (Safari 18.4) and `v1.56.0-noble` (Safari 26.0). They need Docker; start it with `dockerd` if it is not running. Playwright's current WebKit does not show bugs that only older Safari versions have.
- Fix the site, not the test. Never skip or loosen a test to get it to pass.

## 2. Reproduce bugs first

For a bug, write the test in `tests/features/` before the fix and see it fail. Keep it, so the bug cannot come back.

## 3. Look at it

Tests do not see ugly. Take screenshots of every changed page or state with Playwright and open them:

- phone (390px), tablet (820px) and desktop (1440px), in light and dark mode
- the state that changed: menu open, photo viewer open, hover, keyboard focus
- before and after, when something that already existed changes

`git fetch origin main && npm run compare --prefix tests` screenshots every page, the theme menu and the photo viewer before and after, at three widths in both themes. Every screenshot it lists must be one you meant to change: open its before, after and difference images. For the others, "nothing else changed" is a result you can report.

## 4. Get a second look

For changes to scripts, templates or workflows, run the `code-review` skill at medium effort on the branch before opening the pull request, and fix what is real.

## 5. Report

Say what you ran and its result line, attach the screenshots, and list what was not tested: which engines, and real devices. "Should work" is not a result.

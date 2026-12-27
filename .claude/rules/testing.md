---
paths:
  - "tests/**"
  - "ts/**"
  - "templates/**"
---

# Testing

Test everything a visitor could notice breaking, from the outside: what is shown, focused, announced or in the address, not how the code does it.

- `tests/features/`: one file per feature, in every browser. `pages.spec.ts`: every page, automatically. `accessibility`, `metadata`, `files` and `content.spec.ts`: once, in Chromium, because the HTML and the files are the same everywhere.
- For a new feature, cover the normal way, keyboard, touch, small and large screens, a reload or link into its state, empty and wrong input, failed requests, and no JavaScript, as far as they apply.
- See each test fail once, by breaking the code. A test that cannot fail is worse than none.
- `npm run coverage` runs the tests that use the scripts (`features/` and `pages.spec.ts`) and fails if a function in `ts/js/` is never called. That is the minimum, not the goal. `npm run test:files` runs all others.
- Fallbacks count too: remove the feature with `addInitScript`, as in `theme.spec.ts`.

## Writing them

- For what a test takes for granted, use `defined`, `attributeOf` and `textOf` from `helpers.ts`, which fail at once if it is missing, and `createSignal` to hold something back. Inside `page.evaluate` nothing from the file exists, so look elements up with a locator instead.
- Import scripts of the site from `public/`, because Playwright 1.21 cannot load their sources, and add their types to `globals.d.ts`.
- One behavior per test, and a name that reads as a sentence about the site. Tests do not depend on each other or on the number of posts and photos.
- Use `expect(locator)` or `expect.poll`, which wait, never a fixed pause.
- The oldest browsers run in Playwright 1.21, which has no `getByRole`, `filter()` or `toPass()`. Use `page.locator()` with ids, classes and ARIA attributes.
- A test runs on every device unless its title has a tag. A test with its own window size gets `@phone` or `@desktop` (`deviceFor` picks one), and so does one that does not depend on the screen or on touch (`@desktop`). `playwright.config.ts` has the rule.
- Load the page again for each window size. After a resize, Safari 26.0 sometimes keeps the old styles until the next scroll.
- Fewer photos or skipped animations do not make the tests faster. It was measured.
- Wait for `animationsDone` before a click into something that just opened. While it moves, Playwright scrolls the page to try again, and the click lands beside the menu.
- A test that fails in one browser only is a finding: find the cause before you change the test. Three real bugs showed up that way.
- Emulated phones in Safari 15.4 hang when a loaded page is resized: set the size before `goto`, or give the test `@desktop`.
- In Safari 15.4, `evaluate` never returns once the page starts to load another one. Let a timer in the page do the work and report with `console.log`.
- `test.skip` only for something a test browser cannot do, with the reason, and only if another project covers it.
- Tests cannot judge looks: compare screenshots for that.

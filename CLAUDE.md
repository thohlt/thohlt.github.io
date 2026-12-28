# CLAUDE.md

Personal website (thilohohlt.com), built with [Zola](https://www.getzola.org) and published on GitHub Pages. The scripts are strict TypeScript in `ts/`. `build-scripts.mts` only takes the types out, with Node.js alone, so the site itself has no dependencies; `tests/` holds the tests, linters and type checks.

Details about one part of the site are in `.claude/rules/`, which load when you read a matching file. Read the file you are about to change first, also when a script will edit it.

## Priorities

1. Performance, accessibility and SEO, as far as possible: Lighthouse accessibility, best practices and SEO stay at 100, performance as close as possible (LCP under 2.5 s, INP under 200 ms, CLS under 0.05).
2. Content and core functions work without JavaScript and in every browser that has all of [Baseline widely available](https://web.dev/baseline). Use the most modern feature that suits best and is widely available, without a fallback for older browsers. Newer ones are only those in `tests/baseline.ts`, where a browser without them loses nothing but an extra.
3. Phone, tablet and desktop, light and dark mode, touch, mouse and keyboard all count equally.
4. Privacy: no tracking, cookies or requests to other sites. A new storage key, embed, form or host needs an update of the privacy policy.

## How to work

- Work as fast as possible without losing accuracy; usage and cost do not matter. Start as many subagents as help, without asking, and run independent parts at the same time. Do not split work where that would be slower, and never let two agents edit the same file at once.
- Look up how to build a feature well before building it: MDN, web.dev, the WHATWG, W3C and WCAG documents, Can I use and Baseline. Copy the approach of very reliable sites, not of blog posts.
- Fix causes, not symptoms. For a bug, write the test that fails first, then fix it, and look for the same mistake elsewhere.
- Every behavior a visitor could notice breaking has a test, added in the same change (see `.claude/rules/testing.md`).
- Before each commit, run the `verify` skill. Report what ran and what was not tested. "Should work" is not a result.
- One topic per pull request, small enough to review in one sitting. Refactoring and behavior changes go in separate commits.
- When the work teaches something the code cannot show, add it to the matching rule file. When a line there is outdated or the code says it already, delete it. Keep this file under 100 lines.

## Clean code

The linters check most of this (`npm run lint --prefix tests`). The rest is judgment:

- Write for the reader: names say what something is or does, functions do one thing at one level of detail, and related code sits together.
- Build what is needed now, no options or abstractions for later. Repeat something twice before extracting it, but keep each fact (a breakpoint, color or version) in one place.
- Solve it on the lowest layer that can: HTML before CSS before JavaScript, a platform feature before code, code before a dependency.
- Return early instead of nesting, prefer `const` and pure functions, and handle errors where something useful can be done about them.
- Delete unused code. Git remembers it.
- Comments only say why, in one short line, where names and structure cannot: a browser workaround or a surprising decision.
- Types are never bent: no `any`, `as`, `!` or comments that turn off a rule. Data from outside is checked while it is read, and every function says what it returns.
- Match the style of the surrounding file.

## Language

Everything is American English: "recognize", "toward", "gray", "email", dates like "December 22, 2026".

## Commands

- `./build-scripts.mts`: write the scripts from `ts/` to `static/`, needed before `zola serve` and `zola build`. With `--watch` it stays and follows changes, next to `zola serve`. Node.js 22.18 or newer.
- `zola serve`: local server with live reload (`--drafts` shows drafts), also through a tunnel
- `zola build --base-url http://localhost:8080`: build into `public/`, which the tests use. The first build takes about two minutes for the thumbnails.
- `npm ci --prefix tests`: once
- `npm run lint --prefix tests`: type checks (TypeScript 7), Oxlint and Stylelint
- `npm test --prefix tests -- theme --project=chrome-desktop`: one test file in one browser; without arguments, everything
- `npm run compare --prefix tests`: screenshots before and after, against `origin/main`
- `ENGINES=chromium,firefox tests/old-browsers.sh v1.46.1-jammy` and `ENGINES=webkit tests/old-browsers.sh v1.49.1-noble`: tests in older browsers (Docker)

## Decisions by Thilo, not to be undone

- Hand-drawn details give the site its personality: a line drawing in the header of every page, on an uneven pen line under the title that differs from page to page, small ones beside the headings of Uses and Favorites, pen strokes under headings, and photos that hang askew like prints taped to a board, without pins. It still has to look professional.
- The footer has a hand-drawn slope as its upper edge, rising from left to right, with a few trees and a flag, and plenty of space above it. The contact icons keep their own row at the bottom.
- One accent color, the link color, for the current menu entry and the drawings. Borders are gray. Only the check of a key uses red and green.
- Animations are subtle and short. What opens with one also closes with one, wherever the browser can. Paging, the filter and the search results move too. No typewriter on the home page, and no smooth scrolling anywhere.
- The header has plain links and no hamburger menu. Larger screens show the names without icons. Phones show only the icons, and where they do not fit, they scroll while the logo stays.
- Uses and Favorites have plain tables in the style of the other pages, without explanations, cards or pictures. On Favorites the title takes the width and the year stands at the right edge. The computer parts keep their full product names.
- A photo under the pointer dims and shows a white icon on a dark round chip without a border.
- No pagination of the photos: it would split the filter and the viewer.
- Header, title and footer keep the same width on every page, so nothing shifts between pages.
- The light theme is deliberately soft: off-white and dark gray, not white and black.

---
paths:
  - ".github/**"
  - "tests/*.sh"
  - "tests/package.json"
  - "lighthouserc.json"
---

# DevOps

- `main` can be published at any time. `deploy.yml` runs all checks (`ci.yml`), or skips them if a pull request of this repository passed them with exactly the same files in the last 7 days. Then it builds, replaces the `gh-pages` branch, waits until `version.txt` shows the new version on thilohohlt.com, and opens every live page.
- If something broke on the live site, revert the commit first and look for the cause after that.
- Checks give the same result every time. A test that passes only on the retry is a bug: find out why, and never hide it with a wait or a skip.
- "All checks" sums up the jobs of `ci.yml`. Add a new job to its `needs`.
- Whatever a check can enforce belongs in a check, not in these instructions.
- Keep the pipeline fast: run jobs in parallel, build once, and share the result. Every browser waits for `Build`, so nothing else belongs there. Split the slowest engine into more shards when it falls behind the others.
- GitHub runs 20 jobs at a time for the whole account, CodeQL included. One run uses all of them, so more shards only wait.

## Security

- Workflows get `contents: read`, and a job that needs more asks for just that.
- Pin actions to a full commit SHA with the version in a comment, and downloads to a checksum. Dependabot updates actions and test packages monthly, a week after their release.
- Pass `${{ }}` values to scripts through `env`, never inside `run`. No `pull_request_target`.
- No secrets in the repository or in logs. The only one is `PRIVATE_PHOTOS_KEY`, a read-only deploy key of the private repository `private-photos`, which only the deploy job gets.
- The log, caches and artifacts of this repository are public: the private photos, their names and places never go there.

## Pitfalls

- The Zola version and its checksum are in `.github/actions/setup-zola/action.yml`, the only place.
- LFS bandwidth is metered: `pull-photos` pulls the WebPs only (and the JPG of a photo without one) and caches them.
- No images from Docker Hub: it limits the shared runners, which made deploys fail.
- In Playwright's Docker images `npx` runs as the owner of the mounted folder, so `HOME` must be writable or old Firefox hangs.
- `gh-pages` is replaced on every deploy. Never edit it by hand.
- One browser test at a time per processor. With more, GitHub's machines took longer and three tests passed only on the retry.
- Screenshots are compared with half as many workers as cores. With one per core, the same page sometimes renders a little differently.

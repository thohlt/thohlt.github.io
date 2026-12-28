---
paths:
  - ".github/**"
  - "tests/*.sh"
  - "tests/package.json"
  - "lighthouserc.json"
---

# DevOps

- `main` can be published at any time. `deploy.yml` runs all checks (`ci.yml`), or skips them if a pull request of this repository passed them with exactly the same files in the last 7 days. Then it builds, publishes the Pages artifact, waits until `version.txt` shows the new version on thilohohlt.com, and opens every live page.
- If something broke on the live site, revert the commit first and look for the cause after that.
- Checks give the same result every time. A test that passes only on the retry is a bug: find out why, and never hide it with a wait or a skip.
- "All checks" sums up the jobs of `ci.yml`. Add a new job to its `needs`.
- Whatever a check can enforce belongs in a check, not in these instructions.
- Keep the pipeline fast: run jobs in parallel, build once, and share the result. Every browser waits for `Build`, so nothing else belongs there. Split the slowest engine into more shards when it falls behind the others.
- GitHub runs 20 jobs at a time for the whole account, CodeQL included. One run uses all of them, so more shards only wait.

## Security

- Workflows get `contents: read`, and a job that needs more asks for just that.
- Pin actions to a full commit SHA with the version in a comment, and downloads to a checksum. Dependabot updates actions and test packages monthly, a week after their release.
- Whoever can change a release can change what the deploy takes from it. `private-photos/unpack.sh` stops the deploy if the archive has a file with another name than `manage.sh` gives, or it would be a way to add a page past the checks of `main`. It does not check that the files are encrypted.
- Pass `${{ }}` values to scripts through `env`, never inside `run`. No `pull_request_target`.
- No secrets in the repository or in logs. The workflows need none.
- The log, caches, artifacts and releases of this repository are public.

## Pitfalls

- The Zola version and its checksum are in `.github/actions/setup-zola/action.yml`, the only place.
- LFS bandwidth is metered: `pull-photos` pulls the WebPs only (and the JPG of a photo without one) and caches them.
- No images from Docker Hub: it limits the shared runners, which made deploys fail.
- In Playwright's Docker images `npx` runs as the owner of the mounted folder, so `HOME` must be writable or old Firefox hangs.
- Under Settings > Pages, the source is "GitHub Actions". With a branch as the source, `deploy-pages` fails.
- One browser test at a time per processor. With more, GitHub's machines took longer and three tests passed only on the retry.
- Screenshots are compared with half as many workers as cores. With one per core, the same page sometimes renders a little differently.

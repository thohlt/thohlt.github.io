#!/usr/bin/env bash
# Compares screenshots of public/ with those of another commit (default: origin/main).
# Build public/ with --base-url http://localhost:8080 first.
set -euo pipefail

ref=${1:-origin/main}
root=$(git -C "$(dirname "$0")" rev-parse --show-toplevel)
before=$(mktemp -d)
trap 'git -C "$root" worktree remove --force "$before"' EXIT

GIT_LFS_SKIP_SMUDGE=1 git -C "$root" worktree add --quiet --detach "$before" "$(git -C "$root" rev-parse "$ref")"
(
  cd "$before"
  git lfs pull --include="$("$root/.github/actions/pull-photos/list.sh")"
  # Those that did not change need not be made again, which takes minutes.
  [ ! -d "$root/static/processed_images" ] || cp -R "$root/static/processed_images" static/
  # Older commits have JavaScript that needs no build.
  [ ! -f build-scripts.mts ] || ./build-scripts.mts
  zola build --base-url http://localhost:8080
)

cd "$root/tests"
rm -rf comparison
PUBLIC="$before/public" npx playwright test --config compare.config.ts --update-snapshots=all
rm comparison/results.json
npx playwright test --config compare.config.ts || true

jq --exit-status '.errors == []' comparison/results.json > /dev/null
changes=$(jq --raw-output '
  .suites[].suites[] | .title as $theme
  | .specs[] | .title as $title
  | .tests[] | select(.status == "unexpected")
  | "- \($title) (\(.projectName), \($theme))"' comparison/results.json | sort)
echo "Changed screenshots ($(grep -c . <<< "$changes" || true)), before and after in tests/comparison/report:"
echo "$changes"

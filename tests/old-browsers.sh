#!/usr/bin/env bash
# Runs the page and feature tests in the browsers of an older Playwright image.
# v1.21.0-focal: Chromium 101, Firefox 98, Safari 15.4 (the oldest supported)
# v1.56.0-noble: Chromium 141, Firefox 142, Safari 26.0 (rendered popovers wrongly)
set -euo pipefail

tag=$1
version=${tag#v}
version=${version%-*}
root=$(cd "$(dirname "$0")/.." && pwd)
work=$(mktemp -d)
mkdir -p "$work/tests" "$work/private-photos" "$work/static/js"
cp -R "$root"/tests/{playwright.config,site,helpers,pages.spec}.mjs "$root/tests/features" "$work/tests/"
cp "$root/private-photos/seal.mjs" "$work/private-photos/"
cp "$root/static/js/photo-key.mjs" "$work/static/js/"
echo '{"private":true,"type":"module"}' > "$work/tests/package.json"
PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD=1 npm install --silent --no-audit --no-fund --prefix "$work/tests" "@playwright/test@$version"

# npx runs as the owner of the mounted folder, and Firefox hangs if it cannot use $HOME.
docker run --rm --ipc=host -e HOME=/tmp -e CI -e ENGINES \
  -v "$work/tests:/site/tests" -v "$work/private-photos:/site/private-photos:ro" -v "$work/static:/site/static:ro" -v "$root/public:/site/public:ro" -w /site/tests \
  "mcr.microsoft.com/playwright:$tag" npx playwright test "${@:2}"

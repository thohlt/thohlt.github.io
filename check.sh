#!/bin/sh
# Run the checks from .github/workflows/site.yml locally (without Lighthouse).
# Needs Zola and Node.js (npx); zizmor and actionlint are used when installed.
set -eu

cd "$(dirname "$0")"
out="${TMPDIR:-/tmp}/site-check"

echo "== zola check (internal links)"
zola check --skip-external-links

echo "== zola build -> $out"
zola build --base-url http://localhost:8080 -o "$out" --force

if [ -x ./check-csp.sh ]; then
  echo "== Content Security Policy"
  ./check-csp.sh "$out"
fi

echo "== html-validate"
# The output is outside the repository, so name the config.
npx --yes html-validate@11 --config .htmlvalidate.json "$out/**/*.html"

if command -v zizmor >/dev/null; then
  echo "== zizmor"
  zizmor --offline .
else
  echo "== zizmor not installed, skipped"
fi

if command -v actionlint >/dev/null; then
  echo "== actionlint"
  actionlint
else
  echo "== actionlint not installed, skipped"
fi

echo "All checks passed."

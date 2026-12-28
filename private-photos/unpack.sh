#!/usr/bin/env bash
# Unpacks the archive of manage.sh into a folder of the website, for .github/workflows/deploy.yml.
set -euo pipefail

archive=$1
folder=$2
unpacked=$(mktemp -d)
trap 'rm -rf "$unpacked"' EXIT

tar -xf "$archive" -C "$unpacked"
# By their names, because whoever can change a release could otherwise add a page to the website, past the checks of the main branch.
others=$(find "$unpacked" -mindepth 1 -regextype posix-extended ! \( -type f -regex '.*/(index\.json|[0-9a-f]{32})' \) -printf '%P\n')
if [ -n "$others" ]; then
  printf 'The archive of the private photos has files that manage.sh does not make:\n%s\n' "$others" >&2
  exit 1
fi
mkdir -p "$folder"
find "$unpacked" -type f -exec mv -t "$folder" {} +

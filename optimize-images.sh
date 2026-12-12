#!/bin/sh
# Make the large WebP version of every new photo in static/photography/.
# Optional: if a WebP is missing, the build makes one from the JPG instead (slower builds).
# Needs ImageMagick 7 (`magick`). Files that already exist are skipped.
set -eu

command -v magick >/dev/null || { echo "ImageMagick (magick) is not installed." >&2; exit 1; }

dir="$(dirname "$0")/static/photography"
mkdir -p "$dir/optimized"

for f in "$dir"/*.JPG; do
  if [ "$(head -c 7 "$f")" = "version" ]; then
    echo "$(basename "$f") is a Git LFS pointer, not the photo. Run: git lfs install && git lfs pull" >&2
    exit 1
  fi
  out="$dir/optimized/$(basename "${f%.JPG}").WEBP"
  [ -f "$out" ] && continue
  echo "Optimizing $(basename "$f")"
  magick "$f" -auto-orient -resize '2560x>' -quality 75 -strip -define webp:method=6 "$out"
done

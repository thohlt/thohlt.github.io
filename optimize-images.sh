#!/bin/sh
# Make the WebP of every new photo and of every new image in a post.
# Needs ImageMagick 7 (`magick`).
set -eu

command -v magick >/dev/null || { echo "ImageMagick (magick) is not installed." >&2; exit 1; }

root="$(dirname "$0")"
photos="$root/static/photography"
mkdir -p "$photos/optimized"

# Optional: without it, the build makes the WebP, which takes longer.
for f in "$photos"/*.JPG; do
  out="$photos/optimized/$(basename "${f%.JPG}").WEBP"
  [ -f "$out" ] && continue
  if [ "$(head -c 7 "$f")" = "version" ]; then
    echo "$(basename "$f") is a Git LFS pointer, not the photo. Run: git lfs install && git lfs pull" >&2
    exit 1
  fi
  echo "Optimizing $(basename "$f")"
  magick "$f" -auto-orient -resize '2560x>' -quality 75 -strip -define webp:method=6 "$out"
done

# Lossless like the WebP that the build makes, but less than half as large as that.
for f in "$root"/content/blog/*/*.png; do
  out="${f%.png}.webp"
  [ -f "$out" ] && continue
  echo "Optimizing $(basename "$f")"
  magick "$f" +profile '!icc,*' -quality 100 -define webp:lossless=true -define webp:method=6 "$out"
done

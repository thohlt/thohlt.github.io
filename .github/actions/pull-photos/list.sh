#!/usr/bin/env bash
# Prints the photos the build needs, as a git lfs --include pattern.
set -euo pipefail

include="static/photography/optimized/*"
for jpg in static/photography/*.JPG; do
  name=$(basename "$jpg" .JPG)
  [ -f "static/photography/optimized/$name.WEBP" ] || include="$include,$jpg"
done
echo "$include"

#!/usr/bin/env bash
# Converts a video from a camera for the photos page and uploads it. Needs the same tools as private-photos/manage.sh.
set -euo pipefail
shopt -s inherit_errexit

# Git would keep every video forever, and GitHub Pages has only 1 GB.
release=public-videos
max_original_bytes=$((2 * 1024 * 1024 * 1024))

usage() {
  cat >&2 << END
Usage: ./videos.sh <command>

  add <file>      convert a video in MTS, MP4 or MOV and upload it
  remove <name>   delete a video from GitHub, by its name without the ending
END
  exit 1
}

# The first picture of the video and the list of its pieces, for templates/photos.html.
picture_of() { echo "static/photography/optimized/$1.WEBP"; }
list_of() { echo "static/photography/optimized/$1.json"; }

check_video() {
  local video=$1 file=$2 name=$3
  # GitHub changes the names of files with other characters.
  [[ $file =~ ^[0-9A-Za-z_-]+\.[0-9A-Za-z]+$ ]] || fail "\"$file\" may only have letters, digits, - and _ in its name."
  [[ $name != *-web ]] || fail "\"$file\" may not end in \"-web\", like the version for browsers without JavaScript. Rename the file."
  is_video "$video" || fail "\"$file\" cannot be read. MTS, MP4 and MOV work."
  [ ! -e "$(picture_of "$name")" ] || fail "There is already a photo or video called \"$name\". Rename the file."
  # The original is published unchanged.
  if ffprobe -v error -show_entries format_tags:stream_tags "$video" | grep -qi location; then
    fail "\"$file\" says where it was recorded, and everyone could read that. Make a copy without it: ffmpeg -i $file -map 0:v -map 0:a? -map_metadata -1 -c copy copy-of-$file"
  fi
  [ "$(stat -c %s "$video")" -lt "$max_original_bytes" ] || fail "\"$file\" is too large: GitHub allows less than 2 GB per file."
}

# Named by their content, so a second attempt uploads only what is missing.
name_pieces() {
  local folder=$1 target=$2 piece file
  for piece in "$folder/pieces"/*; do
    file=$(sha256sum "$piece" | cut -c 1-32)
    as_script < "$piece" > "$target/$file"
    echo "$file"
  done
}

upload() {
  local path missing=()
  create_release "$release" "Videos of the photos page" "The website shows them on the photos page."
  stored_files "$release" | sed -n 's/^[0-9]* \(.*\) uploaded$/\1/p' > "$work/stored"
  for path in "$@"; do
    grep -qxF "$(basename "$path") $(stat -c %s "$path")" "$work/stored" || missing+=("$path")
  done
  [ $(($(wc -l < "$work/stored") + ${#missing[@]})) -le "$max_files" ] || fail "There is no room for this video: GitHub allows $max_files files in a release."
  # Overwrites what an interrupted upload left.
  if [ ${#missing[@]} -gt 0 ]; then gh release upload "$release" "${missing[@]}" --clobber; fi
}

add() {
  local video=$1 file name
  [ -f "$video" ] || fail "There is no file \"$video\"."
  file=$(basename "$video")
  name=${file%.*}
  check_video "$video" "$file" "$name"
  mkdir "$work/version" "$work/files"
  convert_video "$video" "$work/version"
  name_pieces "$work/version" "$work/files" > "$work/names"
  # In one piece, for browsers without JavaScript.
  cat "$work/version/pieces"/* | ffmpeg -v error -i - -c copy -movflags +faststart "$work/files/$name-web.mp4"
  jq -c --rawfile names "$work/names" '{type, pieces: [[($names | split("\n")), .durations] | transpose[] | select(.[1]) | {file: .[0], duration: .[1]}]}' "$work/version/video" > "$work/list"
  # Before the upload, because "remove" needs it to delete what an interrupted one left.
  cp "$work/list" "$(list_of "$name")"
  echo "Uploading. If this stops, use the same command again, or \"./videos.sh remove $name\" to delete what is already on GitHub."
  upload "$video" "$work/files"/*
  cp "$work/version/large.webp" "$(picture_of "$name")"
  cat << END
Done. Now add it to the end of content/photos/index.md, then commit that file and static/photography/optimized/$name.*:

[[extra.photos]]
file = "$file"
caption = "Place, Country"
year = "$(date +%Y)"
END
}

remove() {
  local name=$1 list id file
  list=$(list_of "$name")
  [ -e "$list" ] || fail "There is no video called \"$name\"."
  # The same recording under another name has the same pieces.
  find static/photography/optimized -name '*.json' ! -name "$name.json" -exec jq -r '.pieces[].file' {} + > "$work/others"
  jq -r '.pieces[].file' "$list" | { grep -vxFf "$work/others" || true; } > "$work/names"
  stored_files "$release" > "$work/stored"
  while read -r id file _; do
    if [[ $file == "$name-web.mp4" || ${file%.*} == "$name" ]] || grep -qxF "$file" "$work/names"; then
      gh api "repos/{owner}/{repo}/releases/assets/$id" --method DELETE < /dev/null
    fi
  done < "$work/stored"
  rm -f "$list" "$(picture_of "$name")"
  echo "Done. Now delete it from content/photos/index.md, then commit."
}

command=${1:-}
argument=${2:-}
[[ $command =~ ^(add|remove)$ && -n $argument ]] || usage
if [ "$command" = add ]; then argument=$(realpath "$argument"); fi
cd "$(dirname "$0")"
# shellcheck source=photo-tools.sh
source ./photo-tools.sh
for tool in gh jq magick; do
  command -v "$tool" > /dev/null || fail "\"$tool\" is not installed. See private-photos/README.md."
done
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
"$command" "$argument"

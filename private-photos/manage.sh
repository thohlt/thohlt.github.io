#!/usr/bin/env bash
# Encrypts the private photos on this computer and publishes them. See README.md.
set -euo pipefail
shopt -s inherit_errexit
umask 077

# Outside the repository, so nothing in it can be committed by accident.
folder=${PRIVATE_PHOTOS_FOLDER:-$HOME/private-photos}
website=${PRIVATE_PHOTOS_SITE:-https://thilohohlt.com}
photos=$folder/photos
people=$folder/people.json
# The names and secrets of the files at GitHub, by the checksum of the photo.
originals=$folder/originals.json
website_photos=$folder/website.json
# Making them takes the most time, so they stay on this computer, also when someone is removed.
smaller_versions=$folder/smaller
release=private-photos
# One file per original, which the browser loads from there: the website has no room for them.
originals_release=private-originals
# GitHub allows this many files in a release.
max_files=1000
# Videos start after the first piece. Shorter ones would start sooner, but fewer minutes would fit in the release.
piece_seconds=8
# The browser has to decrypt each part of an original video in its memory, and phones have little.
part_megabytes=64
# GitHub Pages allows 1 GB for the whole site.
max_megabytes=800
size_step=65536
# Always there, with the list of photos in it. The photos are in archives beside it.
index_archive=private-photos.tar
# The checks run first if they have not passed in the last days.
longest_deploy=$((45 * 60))

# Set while something is published. The folder also keeps out a second command.
work=
advice=

fail() {
  echo "$*" >&2
  exit 1
}

finish() {
  local status=$?
  if [ -n "$work" ]; then rm -rf "$work"; fi
  if [ "$status" != 0 ] && [ -n "$advice" ]; then echo "$advice" >&2; fi
}
trap finish EXIT
trap 'exit 130' INT
trap 'exit 143' TERM

random_hex() { openssl rand -hex "$1"; }

# From hex to bytes.
bytes() {
  local escaped
  escaped=$(printf '%s' "$1" | sed 's/../\\x&/g')
  printf '%b' "$escaped"
}

# HMAC with SHA-512 (RFC 2104). `openssl` can do it too, but only with the key as an option,
# and every user of this computer can see the options of running commands.
hmac() {
  local key inner='' outer='' i
  printf -v key '%-256s' "$1"
  key=${key// /0}
  for ((i = 0; i < 256; i += 2)); do
    printf -v inner '%s\\x%02x' "$inner" $((16#${key:i:2} ^ 0x36))
    printf -v outer '%s\\x%02x' "$outer" $((16#${key:i:2} ^ 0x5c))
  done
  {
    printf '%b' "$outer"
    { printf '%b' "$inner"; cat; } | openssl dgst -sha512 -binary
  } | openssl dgst -sha512 -r | cut -d ' ' -f 1
}

# HKDF with SHA-512 (RFC 5869): a value for one purpose from someone's key.
derive() {
  local key=$1 salt=$2 purpose=$3 extracted
  extracted=$(printf '%s' "$key" | hmac "$salt")
  printf '%s\x01' "$purpose" | hmac "$extracted"
}

# Encrypts the input with one half of the secret, then signs the result and its context with the other,
# so nobody can change it or pass it off as another. ts/js/private-photos.mts opens it.
seal() {
  local secret=$1 context=$2 box signature
  box=$(mktemp -p "$work")
  openssl enc -aes-256-cbc -pbkdf2 -iter 10000 -md sha512 -pass fd:3 -out "$box" 3< <(printf '%s\n' "${secret:64}")
  signature=$({ printf '%s\n' "$context"; cat "$box"; } | hmac "${secret:0:64}")
  cat "$box"
  bytes "$signature"
  rm "$box"
}

# A prefix, 86 random characters (512 bits) and a checksum that finds typos, see ts/js/photo-key.mts.
create_key() {
  local alphabet=0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz
  local key=photos_ rest digits='' i
  while [ ${#key} -lt 93 ]; do key+=$(openssl rand -base64 96 | tr -dc '0-9A-Za-z'); done
  key=${key:0:93}
  # The end of a gzip file has the CRC-32 of its content.
  rest=$(printf '%s' "$key" | gzip -c | tail -c 8 | od -A n -t u4 -N 4 --endian=little)
  for ((i = 0; i < 6; i += 1)); do
    digits=${alphabet:rest % 62:1}$digits
    rest=$((rest / 62))
  done
  echo "$key$digits"
}

# Every image gets a name and a secret of its own, which are in the list of photos.
# It is filled up with zeros, because its exact size would tell which photo it is.
publish_image() {
  local image=$1 type=$2 target=$3 format=${4:-cat} file secret size
  file=$(random_hex 16)
  secret=$(random_hex 64)
  size=$(stat -c %s "$image")
  { cat "$image"; head -c $((size_step - size % size_step)) /dev/zero; } | seal "$secret" "$file" | "$format" > "$target/$file"
  printf '{"file":"%s","key":"%s","size":%s,"type":"%s"}' "$file" "$secret" "$size" "$type"
}

# Makes a smaller version and prints its width and height. Of the metadata, only the color profile stays.
resize() {
  # Only the first picture of an animation.
  magick "$1[0]" -auto-orient -resize "$2x>" +profile '!icc,*' -quality "$3" -define webp:method=6 -format '%w %h' -write info: "$4"
}

make_smaller_versions() {
  local photo=$1 target=$2
  resize "$photo" 960 70 "$target/thumbnail.webp" > /dev/null
  # For phones, as in templates/photos.html.
  resize "$photo" 1600 75 "$target/medium.webp" > /dev/null
  resize "$photo" 2560 75 "$target/large.webp" > "$target/size"
}

# Prints a property of the picture (v) or the sound (a) of a video.
probe() { ffprobe -v error -select_streams "$2:0" -show_entries "stream=$3" -of default=nk=1:nw=1 "$1" | head -n 1; }

# Photos stay as they are, but cameras write videos that no browser plays. H.264 and AAC play everywhere, in Full HD
# at most. Each piece can be played on its own, see ts/js/private-video.mts.
convert_video() {
  local video=$1 target=$2 parts=$work/parts part filters='' sound=()
  if [[ $(probe "$video" v field_order) =~ ^(tt|bb|tb|bt)$ ]]; then filters='bwdif,'; fi
  # HDR of phones, which would look pale in the pictures and in many browsers.
  if [[ $(probe "$video" v color_transfer) =~ ^(arib-std-b67|smpte2084)$ ]]; then
    filters+='zscale=t=linear:npl=100,format=gbrpf32le,tonemap=hable,zscale=p=bt709:t=bt709:m=bt709:r=tv,'
  fi
  # Square pixels, and not enlarged.
  filters+="scale=trunc(iw*sar/2)*2:ih,setsar=1,scale='min(1920,iw)':'min(1920,ih)':force_original_aspect_ratio=decrease:force_divisible_by=2"
  # As long as the picture, because browsers play a piece only where it has both.
  if [ -n "$(probe "$video" a codec_name)" ]; then sound=(-map 0:a:0 -af 'aresample=async=1:first_pts=0,apad' -shortest -c:a aac -b:a 160k -ac 2); fi
  rm -rf "$parts"
  mkdir "$parts" "$target/pieces"
  # No B-frames, because they would delay the first picture, and Safari waits forever for what is missing before it.
  # A key frame every second, because after a jump, a browser has to decode everything from the last one.
  ffmpeg -nostdin -v error -stats -i "$video" -map 0:v:0 "${sound[@]}" -map_metadata -1 -map_chapters -1 \
    -vf "$filters" -fpsmax 60 -c:v libx264 -preset medium -bf 0 -profile:v high -pix_fmt yuv420p -crf 21 -maxrate 8M -bufsize 16M \
    -force_key_frames 'expr:gte(t,n_forced)' \
    -f hls -hls_time "$piece_seconds" -hls_playlist_type vod -hls_segment_type fmp4 -hls_fmp4_init_filename start -hls_segment_filename "$parts/%04d.m4s" "$parts/list.m3u8"
  for part in "$parts"/*.m4s; do cat "$parts/start" "$part" > "$target/pieces/$(basename "$part" .m4s)"; done
  # The first picture, for the gallery.
  ffmpeg -nostdin -v error -i "$target/pieces/0000" -frames:v 1 -f image2 -c:v png "$work/picture"
  make_smaller_versions "$work/picture" "$target"
  sed -n 's/^#EXTINF:\([0-9.]*\).*/\1/p' "$parts/list.m3u8" |
    jq -cs --arg type "$(type_of_piece "$target/pieces/0000")" --argjson parts "$(count_parts "$video")" '{$type, durations: ., $parts}' > "$target/video"
  rm -r "$parts" "$work/picture"
}

count_parts() {
  local bytes=$((part_megabytes * 1024 * 1024))
  echo $((($(stat -c %s "$1") + bytes - 1) / bytes))
}

# Browsers want to know the profile and level of H.264 in hexadecimal: "High" is 64.
type_of_piece() {
  local level audio
  level=$(probe "$1" v level)
  audio=$(probe "$1" a codec_name)
  printf 'video/mp4; codecs="avc1.6400%02x%s"' "$level" "${audio:+, mp4a.40.2}"
}

is_video() {
  local format
  command -v ffprobe > /dev/null || fail "\"ffmpeg\" is not installed, which videos need. See private-photos/README.md."
  format=$(ffprobe -v quiet -select_streams v -show_entries format=format_name:stream=codec_type -of default=nk=1:nw=1 "$1") || return 1
  [[ $format =~ video.*(mpegts|mov,mp4) ]]
}

# Browsers do not let a page read the files of a release, but run them. See ts/js/inline/original-frame.ts.
as_script() {
  printf 'original("'
  base64 -w 0
  printf '")'
}

# Adds the names and secrets of a photo to a list.
remember() {
  local list=$1 id=$2 photo=$3
  id=$id photo=$photo jq -cn '{(env.id): (env.photo | fromjson)}' >> "$work/$list"
  echo "$id" >> "$work/$list-ids"
}

save_encrypted() {
  local list=$1 file=$2
  # First into another file, so an interruption cannot destroy the secrets.
  jq -n 'reduce inputs as $photo ({}; . + $photo)' "$work/$list" > "$file.new"
  mv "$file.new" "$file"
}

encrypt_original() {
  local file=$1 type=$2 id=$3 original
  if is_encrypted originals "$id"; then return; fi
  original=$(publish_image "$file" "$type" "$work/new" as_script)
  remember originals "$id" "$original"
}

encrypt_parts() {
  local video=$1 checksum=$2 total number id
  total=$(count_parts "$video")
  for ((number = 0; number < total; number += 1)); do
    printf -v id '%s-%04d' "$checksum" "$number"
    if is_encrypted originals "$id"; then continue; fi
    dd if="$video" of="$work/part" bs=1M skip=$((number * part_megabytes)) count="$part_megabytes" status=none
    encrypt_original "$work/part" application/octet-stream "$id"
  done
}

encrypt_pieces() {
  local folder=$1 id=$2 piece
  for piece in "$folder/pieces"/*; do encrypt_original "$piece" video/mp4 "$id-${piece##*/}"; done
}

# After a power failure, some can be empty.
has_smaller_versions() { [ -s "$1/size" ] && [ -z "$(find "$1" -empty)" ]; }

keep_smaller_versions() {
  local make=$1 file=$2 folder=$3
  if has_smaller_versions "$folder"; then return; fi
  rm -rf "$folder" "$work/smaller"
  mkdir "$work/smaller"
  "$make" "$file" "$work/smaller"
  # Only now, so an interruption leaves nothing unfinished there.
  mv "$work/smaller" "$folder"
}

# All new ones go into one archive, because GitHub limits the number of uploads per hour.
encrypt_smaller_versions() {
  local folder=$1 id=$2 size video='' thumbnail medium large smaller
  if is_encrypted website "$id"; then return; fi
  size=$(cat "$folder/size")
  if [ -e "$folder/video" ]; then video=$(cat "$folder/video"); fi
  thumbnail=$(publish_image "$folder/thumbnail.webp" image/webp "$work/site")
  medium=$(publish_image "$folder/medium.webp" image/webp "$work/site")
  large=$(publish_image "$folder/large.webp" image/webp "$work/site")
  # In the environment, because other users of this computer cannot see it, unlike options.
  smaller=$(size=$size video=$video thumbnail=$thumbnail medium=$medium large=$large archive=$archive jq -cn '
    (env.size | split(" ") | map(tonumber)) as [$width, $height]
    | {archive: env.archive, $width, $height}
      + (env | {thumbnail, medium, large} | map_values(fromjson))
      + if env.video == "" then {} else {video: (env.video | fromjson)} end')
  remember website "$id" "$smaller"
}

is_encrypted() { grep -qxF "$2" "$work/$1-ids"; }

encrypt_photo() {
  local file=$photos/$1 checksum=$2 type id=$2-$recipe
  local folder=$smaller_versions/$id
  type=$(file --brief --mime-type "$file")
  # Not SVG, which could run scripts when it is opened as an original.
  if [[ $type =~ ^image/(jpeg|png|webp)$ ]]; then
    keep_smaller_versions make_smaller_versions "$file" "$folder"
    encrypt_original "$file" "$type" "$checksum"
  elif [[ ! $type =~ ^image/ ]] && is_video "$file"; then
    keep_smaller_versions convert_video "$file" "$folder"
    encrypt_pieces "$folder" "$id"
    encrypt_parts "$file" "$checksum"
  else
    fail "\"$1\" cannot be read. JPEG, PNG and WebP work, and videos in MTS, MP4 and MOV."
  fi
  encrypt_smaller_versions "$folder" "$id"
}

# Prints the checksum and the path of each photo, the newest first.
list_photos() {
  local path name
  local -A names
  find "$photos" -type f ! -name '.*' -printf '%P\0' > "$work/found"
  while IFS= read -r -d '' path; do
    [[ $path =~ ^[0-9]{4}/[^/]+/[^/]+$ ]] || fail "\"$path\" is not in a folder like \"photos/2026/Oslo, Norway\"."
    name=${path##*/}
    name=${name%.*}
    [ -z "${names[$name]:-}" ] || fail "Two photos are called \"$name\"."
    names[$name]=found
    printf '%s\t%s\t%s\0' "${path%%/*}" "$name" "$path"
  done < "$work/found" | sort -z -t $'\t' -k 1,1r -k 2,2Vr | cut -z -f 3- | (cd "$photos" && xargs -0 --no-run-if-empty sha256sum --zero --)
}

# Prints what the website needs to know about each photo.
join_photos() {
  jq -cRs --arg recipe "$recipe" --slurpfile website "$work/website" --slurpfile originals "$work/originals" '
    # The pieces and parts of a video.
    def numbered($id; $number): "\($id)-\("000\($number)"[-4:])";
    ($website | add) as $website | ($originals | add) as $originals
    | def original($id): $originals[$id] // error("An original is missing");
    split("\u0000") | map(select(. != "")
      | .[:64] as $checksum | (.[66:] | split("/")) as [$year, $caption, $file]
      | {name: ($file | sub("[.][^.]*$"; "")), $year, $caption}
        + ("\($checksum)-\($recipe)" as $id
          | ($website[$id] // error("A photo is missing"))
          | if .video
            then .video |= {
              type,
              pieces: [.durations | to_entries[] | original(numbered($id; .key)) + {duration: .value}],
              file: $file,
              parts: [range(.parts) | original(numbered($checksum; .))]
            }
            else .original = original($checksum) end
          | del(.archive)))' "$work/entries"
}

# The list has a new secret each time, and everyone with access gets it, encrypted with their own key.
# Sorted by the ids, which are random, and not in the order in which people were added.
publish_index() {
  local salt secret key id own_secret own_access
  salt=$(random_hex 32)
  secret=$(random_hex 64)
  jq -r '.[]' "$people" | while IFS= read -r key; do
    id=$(derive "$key" "$salt" id)
    id=${id:0:32}
    own_secret=$(derive "$key" "$salt" encryption)
    own_access=$(printf '%s' "$secret" | seal "$own_secret" "$id" | base64 -w 0)
    printf '{"%s":"%s"}\n' "$id" "$own_access"
  done | sort > "$work/access"
  join_photos | seal "$secret" photos | base64 -w 0 > "$work/list"
  bytes "$salt" | base64 -w 0 > "$work/salt"
  # deploy.yml takes only these archives. So once this list is live, no older photo is.
  jq '.[].archive' "$work/website" | jq -s unique > "$work/archives"
  jq -cn --rawfile salt "$work/salt" --slurpfile access "$work/access" --rawfile photos "$work/list" --slurpfile archives "$work/archives" \
    '{$salt, access: ($access | add // {}), $photos, archives: $archives[0]}' > "$work/index/index.json"
}

create_release() {
  local tag=$1 title=$2
  gh release view "$tag" > /dev/null 2>&1 || gh release create "$tag" --latest=false --title "$title" --notes "Encrypted. The website shows them to people with a key."
}

# Prints the ID, the name and the state of each file. An interrupted upload leaves one that is not "uploaded".
stored_files() {
  local id
  id=$(gh api "repos/{owner}/{repo}/releases/tags/$1" --jq .id)
  gh api --paginate "repos/{owner}/{repo}/releases/$id/assets?per_page=100" --jq '.[] | "\(.id) \(.name) \(.state)"'
}

# Only what is at GitHub counts as uploaded: the list on this computer can be an older copy.
uploaded_names() { stored_files "$1" | sed -n 's/^[0-9]* \(.*\) uploaded$/\1/p' | jq -Rn '[inputs]'; }

find_encrypted_originals() {
  create_release "$originals_release" "Originals of the private photos"
  uploaded_names "$originals_release" > "$work/names"
  jq --slurpfile names "$work/names" --rawfile ids "$work/checksums" --arg recipe "$recipe" '
    ($ids | split("\n") | map(., "\(.)-\($recipe)")) as $ids
    | with_entries(select(IN(.key | sub("-[0-9]{4}$"; ""); $ids[]) and IN(.value.file; $names[0][])))' "$originals" > "$work/originals"
  jq -r 'keys[]' "$work/originals" > "$work/originals-ids"
}

# A deleted photo takes its whole archive with it. The others from there are encrypted again for a new one.
find_encrypted_smaller_versions() {
  create_release "$release" "Private photos"
  uploaded_names "$release" > "$work/names"
  jq --slurpfile names "$work/names" --rawfile ids "$work/checksums" --arg recipe "$recipe" '
    ($ids | split("\n") | map("\(.)-\($recipe)")) as $ids
    | ([to_entries[] | select(IN(.key; $ids[]) | not) | .value.archive] | unique) as $outdated
    | with_entries(select(IN(.value.archive; $names[0][]) and (IN(.value.archive; $outdated[]) | not)))' "$website_photos" > "$work/website"
  jq -r 'keys[]' "$work/website" > "$work/website-ids"
}

list_checksums() { cut -z -c 1-64 "$work/entries" | tr '\0' '\n'; }

# Prints the checksum and the path of each photo that has something left to encrypt.
list_new_photos() {
  jq -r --arg recipe "$recipe" --slurpfile originals "$work/originals" '
    def numbered($id; $number): "\($id)-\("000\($number)"[-4:])";
    to_entries[]
    | .key as $id | ($id | rtrimstr("-\($recipe)")) as $checksum
    | (.value.video | if . then [numbered($id; .durations | keys[]), numbered($checksum; range(.parts))] else [$checksum] end) as $needed
    | select(all($needed[]; in($originals[0])))
    | $checksum' "$work/website" > "$work/finished"
  grep -zvFf "$work/finished" "$work/entries" || true
}

delete_unused_versions() {
  local version checksum
  for version in "$smaller_versions"/*/; do
    version=${version%/}
    checksum=${version##*/}
    grep -qxF "${checksum%"-$recipe"}" "$work/checksums" || rm -rf "$version"
  done
}

# Deletes the files that are not on the list, of which GitHub keeps no version.
delete_other_files() {
  local tag=$1 wanted=$2 id name
  stored_files "$tag" > "$work/stored"
  while read -r id name _; do
    if grep -qxF "$name" "$wanted"; then continue; fi
    gh api "repos/{owner}/{repo}/releases/assets/$id" --method DELETE < /dev/null
  done < "$work/stored"
}

upload_originals() {
  find "$work/new" -type f -print0 | xargs -0 --no-run-if-empty gh release upload "$originals_release"
}

check_size() {
  local megabytes files
  files=$(wc -l < "$work/originals-ids")
  [ "$files" -le "$max_files" ] || fail "There are too many photos and videos for GitHub: together they can have $max_files files, one for each photo, and for videos one for every $piece_seconds seconds and one for every $part_megabytes MB of the original. These have $files."
  # Each file is filled up, see publish_image.
  megabytes=$(jq -s --argjson step "$size_step" 'add // {} | [.[] | .thumbnail, .medium, .large | .size + $step] | add // 0 | . / 1000000 | ceil' "$work/website")
  [ "$megabytes" -le "$max_megabytes" ] || fail "The photos are too large for GitHub Pages: together they can have $max_megabytes MB."
}

# Without the name of the user on this computer.
pack() { (cd "$1" && tar --create --format=ustar --owner=0 --group=0 --numeric-owner --mode=0644 --mtime=@0 --file="$2" -- *); }

# A release, because Git would keep replaced photos forever.
upload() {
  save_encrypted website "$website_photos"
  if [ -n "$(ls "$work/site")" ]; then
    pack "$work/site" "$work/$archive"
    gh release upload "$release" "$work/$archive"
  fi
  # After the photos it names, because the website can be deployed at any time.
  pack "$work/index" "$work/$index_archive"
  gh release upload "$release" "$work/$index_archive" --clobber
  jq -r --arg index "$index_archive" '$index, .[].archive' "$website_photos" > "$work/wanted"
  delete_other_files "$release" "$work/wanted"
  gh workflow run deploy.yml --ref main
}

wait_until_live() {
  local end=$((SECONDS + longest_deploy))
  until curl -fsS --max-time 30 "$website/photography/private/index.json?$(date +%s)" 2> /dev/null | cmp -s - "$work/index/index.json"; do
    [ "$SECONDS" -lt "$end" ] || fail "The website still shows the previous version. See why the last deploy failed: gh run list --workflow deploy.yml"
    sleep 10
  done
}

# Each deploy leaves a copy of the site there for a day, which anyone can download.
delete_old_copies() {
  local id
  gh api "repos/{owner}/{repo}/actions/artifacts?name=github-pages&per_page=100" --jq '.artifacts[] | select(.expired | not) | .id' > "$work/copies"
  while read -r id; do
    gh api "repos/{owner}/{repo}/actions/artifacts/$id" --method DELETE < /dev/null
  done < "$work/copies"
}

publish() {
  local entry checksum path file number=0 total
  # On another computer, this would end everyone's access.
  [ -e "$people" ] || fail "$people does not exist. Start with \"add\", or bring back your copy."
  for file in "$originals" "$website_photos"; do [ -e "$file" ] || echo '{}' > "$file"; done
  mkdir -p "$work/site" "$work/index" "$work/new" "$smaller_versions"
  archive=$(random_hex 16).tar
  # Without anyone who may see them, none leaves this computer. A mistake in the folder must not stop that.
  if [ "$(jq length "$people")" = 0 ]; then : > "$work/entries"; else list_photos > "$work/entries"; fi
  total=$(tr -cd '\0' < "$work/entries" | wc -c)
  [ "$total" -le "$max_files" ] || fail "There can be $max_files private photos and videos at most, and there are $total."
  list_checksums > "$work/checksums"
  if [ "$total" != 0 ]; then delete_unused_versions; fi
  find_encrypted_originals
  find_encrypted_smaller_versions
  list_new_photos > "$work/new-entries"
  total=$(tr -cd '\0' < "$work/new-entries" | wc -c)
  while IFS= read -r -d '' entry; do
    checksum=${entry:0:64}
    path=${entry:66}
    number=$((number + 1))
    echo "Encrypting $number of $total: $path"
    encrypt_photo "$path" "$checksum" < /dev/null
  done < "$work/new-entries"
  check_size
  publish_index
  echo "Uploading…"
  upload
  echo "Waiting until the website shows it, which can take 25 minutes…"
  wait_until_live
  delete_old_copies
  advice="The website shows the change, but not all originals and videos are there yet. Run \"publish\" to try again."
  # Only now, because the previous version named the old ones, and removing someone must not wait for gigabytes.
  # Old and new ones together could be too many for the release.
  jq -r '.[].file' "$work/originals" > "$work/wanted"
  delete_other_files "$originals_release" "$work/wanted"
  save_encrypted originals "$originals"
  echo "Uploading the originals and videos…"
  upload_originals
  echo "Done. Photos and videos: $(wc -l < "$work/checksums"). People with access: $(jq length "$people")."
}

has_access() { [ -e "$people" ] && name=$1 jq -e 'has(env.name)' "$people" > /dev/null; }

# First into another file, so an interruption cannot destroy the keys.
change_people() {
  jq "$1" "$people" > "$people.new"
  mv "$people.new" "$people"
}

add() {
  local key
  if has_access "$1"; then fail "\"$1\" already has access."; fi
  [ -e "$people" ] || echo '{}' > "$people"
  key=$(create_key)
  name=$1 key=$key change_people '.[env.name] = env.key'
  printf 'Key for %s:\n%s\n\nSend it only to %s, in an encrypted messenger such as Signal. It works as soon as this is done:\n\n' "$1" "$key" "$1"
  advice="The key of $1 does not work yet. Run \"publish\" to try again."
  publish
}

remove() {
  has_access "$1" || fail "\"$1\" has no access. \"list\" shows the names."
  # They could have kept the secrets of the files, so each gets a new one. First, so an interruption cannot skip it.
  echo '{}' > "$originals"
  echo '{}' > "$website_photos"
  name=$1 change_people 'del(.[env.name])'
  advice="$1 can still open the photos on the website. Run \"publish\" until it says \"Done\"."
  publish
}

list() {
  if [ ! -e "$people" ] || [ "$(jq length "$people")" = 0 ]; then
    echo "No one has access yet."
  else
    jq -r 'to_entries[] | "\(.key)\n  \(.value)"' "$people"
  fi
}

start() {
  # An empty file would end everyone's access.
  local file
  for file in "$people" "$originals" "$website_photos"; do
    [ ! -e "$file" ] || jq -es 'length == 1 and (.[0] | type == "object")' "$file" > /dev/null 2>&1 || fail "$file is damaged. Bring back your copy."
  done
  # Two at a time could publish the access of someone who was just removed.
  mkdir "$folder/publishing" 2> /dev/null || fail "Another command is still publishing. If not, delete $folder/publishing and try again."
  work=$folder/publishing
}

usage() {
  cat >&2 << END
Usage: ./private-photos/manage.sh <command>

  add <name>      give someone access and get the key for them
  remove <name>   end the access of one person; everyone else keeps theirs
  list            show everyone with access, with their keys
  publish         publish the photos in $photos
END
  exit 1
}

for tool in curl file gh jq magick openssl; do
  command -v "$tool" > /dev/null || fail "\"$tool\" is not installed. See private-photos/README.md."
done
# Only for this user of the computer.
mkdir -p "$photos"
chmod 700 "$folder"
cd "$(dirname "$0")"

# A change to what is made of a photo makes all of them new.
recipe=$({ echo "$piece_seconds $part_megabytes"; declare -f resize make_smaller_versions convert_video probe type_of_piece count_parts publish_image seal; } | sha256sum | cut -c 1-16)

command=${1:-}
name=${*:2}
case $command in
  add | remove) [ -n "$name" ] || usage; start; "$command" "$name" ;;
  publish) start; publish ;;
  list) list ;;
  *) usage ;;
esac

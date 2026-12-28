# What videos.sh and private-photos/manage.sh share. They set $work, a folder for temporary files.
# shellcheck shell=bash disable=SC2034,SC2154

# GitHub allows this many files in a release.
max_files=1000
# Videos start after the first piece. Shorter ones would start sooner, but fewer minutes would fit in the release.
piece_seconds=8
# The browser has to decrypt each part of an original video in its memory, and phones have little.
part_megabytes=64

fail() {
  echo "$*" >&2
  exit 1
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

# In seconds from the start of the file, where the sound can begin before the picture.
picture_end() {
  ffprobe -v error -select_streams v:0 -show_entries stream=start_time,duration:format=start_time -of json "$1" |
    jq '(.streams[0] | (.start_time | tonumber) + (.duration | tonumber)) - (.format.start_time | tonumber)'
}

# Photos stay as they are, but cameras write videos that no browser plays. H.264 and AAC play everywhere, in Full HD
# at most. Each piece can be played on its own, see ts/js/video-player.mts.
convert_video() {
  local video=$1 target=$2 parts=$work/parts part filters='' sound=() end
  if [[ $(probe "$video" v field_order) =~ ^(tt|bb|tb|bt)$ ]]; then filters='bwdif,'; fi
  # HDR of phones, which would look pale in the pictures and in many browsers.
  if [[ $(probe "$video" v color_transfer) =~ ^(arib-std-b67|smpte2084)$ ]]; then
    filters+='zscale=t=linear:npl=100,format=gbrpf32le,tonemap=hable,zscale=p=bt709:t=bt709:m=bt709:r=tv,'
  fi
  # Square pixels, and not enlarged.
  filters+="scale=trunc(iw*sar/2)*2:ih,setsar=1,scale='min(1920,iw)':'min(1920,ih)':force_original_aspect_ratio=decrease:force_divisible_by=2"
  # As long as the picture, because browsers play a piece only where it has both. Not with -shortest, which FFmpeg 9.1
  # applies seconds too late.
  end=$(picture_end "$video")
  if [ -n "$(probe "$video" a codec_name)" ]; then sound=(-map 0:a:0 -af "aresample=async=1:first_pts=0,apad=whole_dur=$end,atrim=end=$end" -c:a aac -b:a 160k -ac 2); fi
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
  command -v ffprobe > /dev/null || fail "\"ffmpeg\" is not installed, which videos need. On Arch Linux: sudo pacman -S ffmpeg"
  format=$(ffprobe -v quiet -select_streams v -show_entries format=format_name:stream=codec_type -of default=nk=1:nw=1 "$1") || return 1
  [[ $format =~ video.*(mpegts|mov,mp4) ]]
}

# Browsers do not let a page read the files of a release, but run them. See ts/js/inline/original-frame.ts.
as_script() {
  printf 'original("'
  base64 -w 0
  printf '")'
}

create_release() {
  local tag=$1 title=$2 notes=$3
  gh release view "$tag" > /dev/null 2>&1 || gh release create "$tag" --latest=false --title "$title" --notes "$notes"
}

# Prints the ID, the name, the size and the state of each file. An interrupted upload leaves one that is not "uploaded".
stored_files() {
  local id
  id=$(gh api "repos/{owner}/{repo}/releases/tags/$1" --jq .id)
  gh api --paginate "repos/{owner}/{repo}/releases/$id/assets?per_page=100" --jq '.[] | "\(.id) \(.name) \(.size) \(.state)"'
}

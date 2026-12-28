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
# The names and secrets of the originals on GitHub, by the checksum of the photo.
originals=$folder/originals.json
release=private-photos
# In Git LFS, so they do not count against the limit of GitHub Pages. GitHub keeps them forever.
branch=private-originals
# GitHub Pages allows 1 GB for the whole site.
max_megabytes=800
size_step=65536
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
  local image=$1 type=$2 target=$3 file secret size
  file=$(random_hex 16)
  secret=$(random_hex 64)
  size=$(stat -c %s "$image")
  { cat "$image"; head -c $((size_step - size % size_step)) /dev/zero; } | seal "$secret" "$file" > "$target/$file"
  printf '{"file":"%s","key":"%s","size":%s,"type":"%s"}' "$file" "$secret" "$size" "$type"
}

# Makes a smaller version and prints its width and height. Of the metadata, only the color profile stays.
resize() {
  # Only the first picture of an animation.
  magick "$1[0]" -auto-orient -resize "$2x>" +profile '!icc,*' -quality "$3" -define webp:method=6 -format '%w %h' -write info: "$4"
}

# Removing someone must not fail because of an original, for example when Git LFS is full.
handles_originals() { [ "$command" != remove ] && [ "$(jq length "$people")" != 0 ]; }

# GitHub keeps every version, so an original is encrypted and uploaded only once.
publish_original() {
  local path=$1 type=$2 checksum original
  checksum=$(sha256sum < "$path" | cut -d ' ' -f 1)
  original=$(cat "$work/known" "$work/originals" | checksum=$checksum jq -cn 'reduce inputs as $known ({}; . + $known) | .[env.checksum] // empty')
  if [ -z "$original" ] && ! handles_originals; then
    : > "$work/incomplete"
    printf null
    return
  fi
  if [ -z "$original" ]; then original=$(publish_image "$path" "$type" "$work/new"); fi
  checksum=$checksum original=$original jq -cn '{(env.checksum): (env.original | fromjson)}' >> "$work/originals"
  printf '%s' "$original"
}

publish_photo() {
  local path=$1 type size thumbnail medium large original megabytes
  type=$(file --brief --mime-type "$photos/$path")
  # Not SVG, which could run scripts when it is opened as an original.
  [[ $type =~ ^image/(jpeg|png|webp)$ ]] || fail "\"$path\" cannot be read. JPEG, PNG and WebP work."
  resize "$photos/$path" 960 70 "$work/thumbnail.webp" > /dev/null
  # For phones, as in templates/photos.html.
  resize "$photos/$path" 1600 75 "$work/medium.webp" > /dev/null
  size=$(resize "$photos/$path" 2560 75 "$work/large.webp")
  thumbnail=$(publish_image "$work/thumbnail.webp" image/webp "$work/site")
  medium=$(publish_image "$work/medium.webp" image/webp "$work/site")
  large=$(publish_image "$work/large.webp" image/webp "$work/site")
  original=$(publish_original "$photos/$path" "$type")
  megabytes=$(du --summarize --apparent-size --block-size=1000000 "$work/site" | cut -f 1)
  [ "$megabytes" -le "$max_megabytes" ] || fail "The photos are too large for GitHub Pages: together they can have $max_megabytes MB."
  # In the environment, because other users of this computer cannot see it, unlike options.
  path=$path size=$size thumbnail=$thumbnail medium=$medium large=$large original=$original jq -n '
    (env.path | split("/")) as [$year, $caption, $file]
    | (env.size | split(" ") | map(tonumber)) as [$width, $height]
    | {name: ($file | sub("[.][^.]*$"; "")), $year, $caption, $width, $height}
      + (env | {thumbnail, medium, large, original} | map_values(fromjson) | del(.original | nulls))'
}

# Prints the paths, the newest photo first.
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
  done < "$work/found" | sort -z -t $'\t' -k 1,1r -k 2,2Vr | cut -z -f 3-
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
  jq -cs . "$work/photos" | seal "$secret" photos | base64 -w 0 > "$work/list"
  bytes "$salt" | base64 -w 0 > "$work/salt"
  jq -cn --rawfile salt "$work/salt" --slurpfile access "$work/access" --rawfile photos "$work/list" \
    '{$salt, access: ($access | add // {}), $photos}' > "$work/site/index.json"
}

git_originals() {
  git -C "$work/branch" -c user.name=private-photos -c user.email=private-photos@localhost -c commit.gpgsign=false "$@"
}

stored_originals() { find "$work/branch" -maxdepth 1 -type f ! -name '.*' -printf '%f\n' | sort; }

# Only what is in the branch counts as uploaded: the list on this computer can be an older copy.
fetch_originals() {
  local repository
  repository=${PRIVATE_PHOTOS_REPOSITORY:-$(git remote get-url --push origin)}
  git init --quiet --initial-branch="$branch" "$work/branch"
  git_originals lfs install --local --skip-smudge > /dev/null
  git_originals remote add origin "$repository"
  if [ -n "$(git_originals ls-remote origin "refs/heads/$branch")" ]; then
    git_originals pull --quiet --depth=1 origin "refs/heads/$branch"
  fi
  stored_originals | jq -Rn '[inputs]' > "$work/stored"
  jq --slurpfile stored "$work/stored" 'with_entries(select(IN(.value.file; $stored[0][])))' "$originals" > "$work/known"
}

push_originals() {
  git_originals add --all
  if git_originals diff --cached --quiet; then return; fi
  git_originals commit --quiet --message "Update the originals"
  git_originals push --quiet origin "HEAD:refs/heads/$branch"
}

remember_originals() {
  jq -n 'reduce inputs as $original ({}; . + $original)' "$@" > "$originals.new"
  mv "$originals.new" "$originals"
}

# They are remembered only once they have arrived, so a failed upload is repeated the next time.
upload_originals() {
  echo '[0-9a-f]* filter=lfs diff=lfs merge=lfs -text' > "$work/branch/.gitattributes"
  find "$work/new" -type f -exec mv -t "$work/branch" {} +
  push_originals
  remember_originals "$work/known" "$work/originals"
}

# The secrets of deleted photos go with them.
delete_old_originals() {
  jq -r '.[].file' "$work/originals" | sort > "$work/wanted"
  stored_originals | comm -23 - "$work/wanted" | (cd "$work/branch" && xargs --no-run-if-empty rm --)
  push_originals
  remember_originals "$work/originals"
}

upload() {
  # Without the name of the user on this computer.
  (cd "$work/site" && tar --create --format=ustar --owner=0 --group=0 --numeric-owner --mode=0644 --mtime=@0 --file="$work/private-photos.tar" -- *)
  gh release view "$release" > /dev/null 2>&1 || gh release create "$release" --latest=false --title "Private photos" --notes "Encrypted. The website shows them to people with a key."
  # A release, because Git would keep replaced photos forever. This deletes them.
  gh release upload "$release" "$work/private-photos.tar" --clobber
  gh workflow run deploy.yml --ref main
}

wait_until_live() {
  local end=$((SECONDS + longest_deploy))
  until curl -fsS --max-time 30 "$website/photography/private/index.json?$(date +%s)" 2> /dev/null | cmp -s - "$work/site/index.json"; do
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
  local path number=0
  # On another computer, this would end everyone's access.
  [ -e "$people" ] || fail "$people does not exist. Start with \"add\", or bring back your copy."
  [ -e "$originals" ] || echo '{}' > "$originals"
  mkdir "$work/site" "$work/new"
  cp "$originals" "$work/known"
  if handles_originals; then fetch_originals; fi
  : > "$work/photos"
  : > "$work/originals"
  # Without anyone who may see them, none leaves this computer.
  if [ "$(jq length "$people")" = 0 ]; then : > "$work/paths"; else list_photos > "$work/paths"; fi
  while IFS= read -r -d '' path; do
    number=$((number + 1))
    echo "Encrypting photo $number: $path"
    publish_photo "$path" < /dev/null >> "$work/photos"
  done < "$work/paths"
  publish_index
  echo "Uploading…"
  # Before the list that names them.
  if handles_originals; then upload_originals; fi
  upload
  echo "Waiting until the website shows it, which can take 25 minutes…"
  wait_until_live
  delete_old_copies
  advice="Everything is published, but the originals of deleted photos are still at GitHub. Run \"publish\" to try again."
  # After the website stopped naming them.
  if handles_originals; then delete_old_originals; fi
  if [ -e "$work/incomplete" ]; then echo "New photos have no original yet. Run \"publish\" to add it."; fi
  echo "Done. Photos: $number. People with access: $(jq length "$people")."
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
  for file in "$people" "$originals"; do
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

for tool in curl file gh git git-lfs jq magick openssl; do
  command -v "$tool" > /dev/null || fail "\"$tool\" is not installed. See private-photos/README.md."
done
# Only for this user of the computer.
mkdir -p "$photos"
chmod 700 "$folder"
cd "$(dirname "$0")"

command=${1:-}
name=${*:2}
case $command in
  add | remove) [ -n "$name" ] || usage; start; "$command" "$name" ;;
  publish) start; publish ;;
  list) list ;;
  *) usage ;;
esac

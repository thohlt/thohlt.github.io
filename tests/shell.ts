// What the tests of the shell scripts share.
import { spawnSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { delimiter, join } from "node:path";
import { defined } from "./helpers.ts";

// Version 7 of ImageMagick has one command for everything, version 6 one for each task.
const HAS_MAGICK = spawnSync("magick", ["-version"]).status === 0;
export const magick = (...options: string[]): string => {
  const { status, stdout, stderr } = spawnSync(HAS_MAGICK ? "magick" : "convert", options, { encoding: "utf8" });
  if (status !== 0) throw new Error(stderr);
  return stdout;
};

// Stands in for the GitHub CLI: it writes down each call and keeps the uploaded files, and a deploy shows them on the website.
// Each file of a release has the number of its inode as ID.
const GH = `#!/bin/sh
echo "$*" >> "$GH_WORK/calls"
case "$*" in "\${GH_FAILS:-nothing}"*) echo "no connection" >&2; exit 1 ;; esac
case "$*" in
  "release upload "*)
    release=$3
    shift 3
    for file; do if [ "$file" != --clobber ]; then cp "$file" "$GH_WORK/releases/$release"; fi; done ;;
  "workflow run"*) tar -xOf "$GH_WORK/releases/private-photos/private-photos.tar" index.json > "$GH_WORK/live.json" ;;
  *"releases/tags/"*) echo "\${2##*/}" ;;
  *"/assets?"*)
    release=\${3%/assets*}
    find "$GH_WORK/releases/\${release##*/}" -type f -printf "%i %f %s uploaded\\n" | while read -r id name size state; do
      if grep -qs "$name" "$GH_WORK/interrupted"; then state=starter; fi
      echo "$id $name $size $state"
    done ;;
  *"releases/assets/"*DELETE) id=\${2##*/}; find "$GH_WORK/releases" -inum "$id" -delete ;;
  *"artifacts?name=github-pages"*) echo 41; echo 42 ;;
esac
exit 0
`;

export const installCommands = (work: string, releases: string[]): void => {
  mkdirSync(join(work, "bin"));
  for (const release of releases) mkdirSync(join(work, "releases", release), { recursive: true });
  writeFileSync(join(work, "bin/gh"), GH, { mode: 0o755 });
  const command = spawnSync("which", [HAS_MAGICK ? "magick" : "convert"], { encoding: "utf8" }).stdout.trim();
  writeFileSync(join(work, "bin/magick"), `#!/bin/sh\necho "$1" >> "$GH_WORK/resized"\nexec ${command} "$@"\n`, { mode: 0o755 });
};

// The environment for a script that uses them. `fails` is the start of a call to GitHub.
export const commandsIn = (work: string, fails = ""): NodeJS.ProcessEnv => ({
  ...process.env,
  PATH: join(work, "bin") + delimiter + defined(process.env.PATH),
  GH_WORK: work,
  GH_FAILS: fails,
});

// Interlaced, with pixels that are not square and Dolby Digital sound.
export const LIKE_A_CAMCORDER = ["-vf", "tinterlace=interleave_top,setsar=4/3", "-r", "25", "-flags", "+ildct+ilme", "-c:a", "ac3", "-f", "mpegts", "-mpegts_m2ts_mode", "1"];

export const recordVideo = (path: string, ...options: string[]): void => {
  const sources = ["-f", "lavfi", "-i", "testsrc2=size=360x288:rate=50", "-f", "lavfi", "-i", "sine=440:sample_rate=48000", "-t", "10"];
  const { status, stderr } = spawnSync("ffmpeg", ["-v", "error", ...sources, "-c:v", "libx264", "-preset", "ultrafast", ...options, path], { encoding: "utf8" });
  if (status !== 0) throw new Error(stderr);
};

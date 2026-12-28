import { type ChildProcess, spawn, spawnSync } from "node:child_process";
import { chmodSync, copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, symlinkSync, writeFileSync } from "node:fs";
import { type Server, type ServerResponse, createServer } from "node:http";
import { tmpdir } from "node:os";
import { delimiter, join } from "node:path";
import { expect, test } from "@playwright/test";
import { photosFrom } from "../public/js/photo-index.mjs";
import type { Photo, SealedFile } from "../ts/js/photo-index.mts";
import { defined, portOf } from "./helpers.ts";
import { derive, idOf, open, readIndex } from "./sealing.ts";
import { problemOf } from "../public/js/photo-key.mjs";

const SCRIPT = new URL("../private-photos/manage.sh", import.meta.url).pathname;
const UNPACK_SCRIPT = new URL("../private-photos/unpack.sh", import.meta.url).pathname;
// Version 7 of ImageMagick has one command for everything, version 6 one for each task.
const HAS_MAGICK = spawnSync("magick", ["-version"]).status === 0;
const magick = (...options: string[]): string => {
  const { status, stdout, stderr } = spawnSync(HAS_MAGICK ? "magick" : "convert", options, { encoding: "utf8" });
  if (status !== 0) throw new Error(stderr);
  return stdout;
};

test.skip(() => test.info().project.name !== "chrome-desktop", "the script is the same for every browser");

let work: string;
let folder: string;
let website: Server;
let running: ChildProcess;

type Files = Record<string, Buffer>;

// Stands in for the GitHub CLI: it writes down each call and keeps the uploaded files, and a deploy shows them on the website.
// The files of the release "private-originals" have the number of their inode as ID.
const GH = `#!/bin/sh
echo "$*" >> "$GH_WORK/calls"
case "$*" in "\${GH_FAILS:-nothing}"*) echo "no connection" >&2; exit 1 ;; esac
case "$*" in
  "release upload private-photos "*) cp "$4" "$GH_WORK/private-photos.tar" ;;
  "release upload private-originals "*) shift 3; cp "$@" "$GH_WORK/originals" ;;
  "workflow run"*) tar -xOf "$GH_WORK/private-photos.tar" index.json > "$GH_WORK/live.json" ;;
  *"releases/tags/private-originals"*) echo 7 ;;
  *"releases/7/assets?"*) 
    find "$GH_WORK/originals" -type f -printf "%i %f uploaded\\n" | while read -r id name state; do
      if grep -qs "$name" "$GH_WORK/interrupted"; then state=starter; fi
      echo "$id $name $state"
    done ;;
  *"releases/assets/"*DELETE) id=\${2##*/}; find "$GH_WORK/originals" -inum "$id" -delete ;;
  *"artifacts?name=github-pages"*) echo 41; echo 42 ;;
esac
exit 0
`;

test.beforeEach(async () => {
  work = mkdtempSync(join(tmpdir(), "private-photos-test-"));
  folder = join(work, "home");
  mkdirSync(join(work, "bin"));
  mkdirSync(join(work, "originals"));
  writeFileSync(join(work, "bin/gh"), GH);
  chmodSync(join(work, "bin/gh"), 0o755);
  if (!HAS_MAGICK) symlinkSync(spawnSync("which", ["convert"], { encoding: "utf8" }).stdout.trim(), join(work, "bin/magick"));
  website = createServer((request, response) => {
    const isIndex = request.url?.startsWith("/photography/private/index.json?") === true && existsSync(join(work, "live.json"));
    response.end(isIndex ? readFileSync(join(work, "live.json")) : "");
  });
  await new Promise<void>((resolve) => { website.listen(0, "127.0.0.1", resolve); });
});

test.afterEach(() => {
  website.close();
  rmSync(work, { recursive: true });
});

// Taken upright, with a place in the metadata.
const EXIF = Buffer.from("45786966000049492a0008000000020012010300010000000600000025880400010000002600000000000000010000000200020000004e00000000000000", "hex");

const addPhoto = (place: string, name: string): void => {
  const path = join(folder, "photos", place, name);
  mkdirSync(join(folder, "photos", place), { recursive: true });
  magick("-size", "3000x2000", "gradient:teal-navy", path);
  const jpeg = readFileSync(path);
  const length = Buffer.from([0xFF, 0xE1, 0, EXIF.length + 2]);
  writeFileSync(path, Buffer.concat([jpeg.subarray(0, 2), length, EXIF, jpeg.subarray(2)]));
};

interface Result {
  status: number | null;
  stdout: string;
  stderr: string;
}

const manage = (options: string[], { fails = "" } = {}): Promise<Result> => new Promise((resolve) => {
  const env = {
    ...process.env,
    PATH: join(work, "bin") + delimiter + defined(process.env.PATH),
    PRIVATE_PHOTOS_FOLDER: folder,
    PRIVATE_PHOTOS_SITE: `http://127.0.0.1:${portOf(website)}`,
    GH_WORK: work,
    GH_FAILS: fails,
  };
  const script = spawn(SCRIPT, options, { env });
  running = script;
  const output = { stdout: "", stderr: "" };
  for (const name of ["stdout", "stderr"] as const) script[name].on("data", (text: Buffer) => { output[name] += String(text); });
  script.on("close", (status) => { resolve({ status, ...output }); });
});

const add = async (name: string): Promise<string> => defined(/^photos_\w+$/mu.exec((await manage(["add", name])).stdout)?.[0]);
const calls = (): string => readFileSync(join(work, "calls"), "utf8");
const uploads = (): string[] => (existsSync(join(work, "calls")) ? calls().split("\n").filter((call) => call.startsWith("release upload")) : []);

const filesIn = (path: string): Files => Object.fromEntries(readdirSync(path).filter((name) => !name.startsWith(".")).map((name) => [name, readFileSync(join(path, name))]));

const unpack = (archive: string, output: string): ReturnType<typeof spawnSync> => spawnSync(UNPACK_SCRIPT, [archive, output], { encoding: "utf8" });

const published = (): Files => {
  const output = mkdtempSync(join(work, "site-"));
  expect(unpack(join(work, "private-photos.tar"), output).status).toBe(0);
  return filesIn(output);
};

const originalScripts = (): Files => filesIn(join(work, "originals"));
// They are scripts, see ts/js/inline/original-frame.ts.
const publishedOriginals = (): Files => Object.fromEntries(Object.entries(originalScripts()).map(([name, script]) => (
  [name, Buffer.from(defined(/^original\("([\w+/=]+)"\)$/u.exec(String(script))?.[1]), "base64")]
)));

const photosFor = (key: string, files: Files): Photo[] | undefined => {
  const { salt, access, photos } = readIndex(files["index.json"]);
  const saltBytes = Buffer.from(salt, "base64");
  const id = idOf(key, saltBytes);
  const sealed = access[id];
  if (sealed === undefined) return undefined;
  const secret = open(derive(key, saltBytes, "encryption").toString("hex"), id, Buffer.from(sealed, "base64")).toString();
  return photosFrom(JSON.parse(String(open(secret, "photos", Buffer.from(photos, "base64")))));
};

const firstPhotoFor = (key: string, files: Files): Required<Photo> => {
  const photo = defined(photosFor(key, files)?.[0]);
  return { ...photo, medium: defined(photo.medium), original: defined(photo.original) };
};

const openImage = ({ file, key, size }: SealedFile, files: Files): Buffer<ArrayBuffer> => open(key, file, defined(files[file])).subarray(0, size);

const summaryOf = (image: Buffer): string => {
  const path = join(work, "image");
  writeFileSync(path, image);
  return magick(path, "-format", "%m %w %h %[EXIF:*]", "info:").trim();
};

test("photos are published encrypted, upright, smaller and without metadata", async () => {
  addPhoto("2025/Oslo, Norway", "DSC00002.JPG");
  addPhoto("2026/Rügen, Germany", "DSC00001.JPG");
  const anna = await add("Anna");
  const files = published();
  expect(Object.keys(files)).toHaveLength(2 * 3 + 1);
  const photos = defined(photosFor(anna, files));
  expect(photos.map(({ year, caption, name }) => [year, caption, name])).toEqual([["2026", "Rügen, Germany", "DSC00001"], ["2025", "Oslo, Norway", "DSC00002"]]);
  for (const { thumbnail, medium, large, width, height } of photos) {
    expect([width, height]).toEqual([2000, 3000]);
    expect([thumbnail, defined(medium), large].map((image) => summaryOf(openImage(image, files)))).toEqual(["WEBP 960 1440", "WEBP 1600 2400", "WEBP 2000 3000"]);
  }
  expect(calls()).toContain("workflow run deploy.yml");
});

test("originals are published encrypted and unchanged, in a release instead of on the website", async () => {
  addPhoto("2026/Oslo, Norway", "DSC00001.JPG");
  const anna = await add("Anna");
  const files = published();
  const { original } = firstPhotoFor(anna, files);
  expect(original.type).toBe("image/jpeg");
  expect(files[original.file]).toBe(undefined);
  expect(openImage(original, publishedOriginals()).equals(readFileSync(join(folder, "photos/2026/Oslo, Norway/DSC00001.JPG")))).toBe(true);
});

test("each original is uploaded only once, and a deleted one leaves GitHub and the computer", async () => {
  addPhoto("2026/Oslo, Norway", "DSC00001.JPG");
  addPhoto("2025/Bergen, Norway", "DSC00002.JPG");
  // All three have the same content.
  copyFileSync(join(folder, "photos/2025/Bergen, Norway/DSC00002.JPG"), join(folder, "photos/2026/Oslo, Norway/DSC00003.JPG"));
  const anna = await add("Anna");
  const before = publishedOriginals();
  expect(Object.keys(before)).toHaveLength(1);
  const uploadsBefore = uploads().filter((call) => call.includes("private-originals"));
  await add("Ben");
  expect(publishedOriginals()).toEqual(before);
  expect(uploads().filter((call) => call.includes("private-originals"))).toEqual(uploadsBefore);

  rmSync(join(folder, "photos/2025"), { recursive: true });
  rmSync(join(folder, "photos/2026/Oslo, Norway/DSC00003.JPG"));
  writeFileSync(join(folder, "photos/2026/Oslo, Norway/DSC00001.JPG"), "changed", { flag: "a" });
  expect((await manage(["publish"])).status).toBe(0);
  const { original } = firstPhotoFor(anna, published());
  const after = publishedOriginals();
  expect(Object.keys(after)).toEqual([original.file]);
  expect(before[original.file]).toBe(undefined);
  expect(openImage(original, after).toString().endsWith("changed")).toBe(true);
  const remembered = readFileSync(join(folder, "originals.json"), "utf8");
  expect(remembered).toContain(original.key);
  for (const file of Object.keys(before)) expect(remembered).not.toContain(file);
  expect(statSync(join(folder, "originals.json")).mode & 0o777).toBe(0o600);
});

test("originals are deleted when no one has access anymore", async () => {
  addPhoto("2026/Oslo, Norway", "DSC00001.JPG");
  await add("Anna");
  await manage(["remove", "Anna"]);
  expect(originalScripts()).toEqual({});
  const ben = await add("Ben");
  expect(Object.keys(originalScripts())).toEqual([firstPhotoFor(ben, published()).original.file]);
});

test("removing someone gives every original a new secret and deletes the old ones", async () => {
  addPhoto("2026/Oslo, Norway", "DSC00001.JPG");
  const anna = await add("Anna");
  const ben = await add("Ben");
  const old = firstPhotoFor(ben, published()).original;
  expect((await manage(["remove", "Ben"])).status).toBe(0);
  const { original } = firstPhotoFor(anna, published());
  expect(original.key).not.toBe(old.key);
  expect(Object.keys(originalScripts())).toEqual([original.file]);
});

test("original that could not be uploaded is uploaded the next time", async () => {
  addPhoto("2026/Oslo, Norway", "DSC00001.JPG");
  const { status, stderr } = await manage(["add", "Anna"], { fails: "release upload private-originals" });
  expect(status).not.toBe(0);
  expect(stderr).toContain('Run "publish" to try again');
  expect((await manage(["publish"])).status).toBe(0);
  const anna = defined(/photos_\w+/u.exec((await manage(["list"])).stdout)?.[0]);
  const { original } = firstPhotoFor(anna, published());
  expect(openImage(original, publishedOriginals())).toHaveLength(original.size);
});

test("removing someone ends their access also when GitHub does not accept the new originals", async () => {
  addPhoto("2026/Oslo, Norway", "DSC00001.JPG");
  const anna = await add("Anna");
  const ben = await add("Ben");
  expect((await manage(["remove", "Ben"], { fails: "release upload private-originals" })).status).not.toBe(0);
  expect(photosFor(ben, published())).toBe(undefined);
  expect(photosFor(anna, published())).toHaveLength(1);
  // Nor can they still open the old ones.
  expect(originalScripts()).toEqual({});
});

test("mistake in the folder keeps the originals when someone is removed", async () => {
  addPhoto("2026/Oslo, Norway", "DSC00001.JPG");
  await add("Anna");
  await add("Ben");
  const before = publishedOriginals();
  writeFileSync(join(folder, "photos/stray.jpg"), "");
  expect((await manage(["remove", "Ben"])).stderr).toContain("is not in a folder");
  expect(publishedOriginals()).toEqual(before);
});

test("old originals make room before new ones are uploaded", async () => {
  addPhoto("2026/Oslo, Norway", "DSC00001.JPG");
  await add("Anna");
  writeFileSync(join(folder, "photos/2026/Oslo, Norway/DSC00001.JPG"), "changed", { flag: "a" });
  rmSync(join(work, "calls"));
  await manage(["publish"]);
  expect(calls().indexOf("releases/assets/")).toBeGreaterThan(-1);
  expect(calls().indexOf("releases/assets/")).toBeLessThan(calls().indexOf("release upload private-originals"));
});

test("half uploaded original is not named and is deleted", async () => {
  addPhoto("2026/Oslo, Norway", "DSC00001.JPG");
  const anna = await add("Anna");
  const [half] = Object.keys(originalScripts());
  writeFileSync(join(work, "interrupted"), defined(half));
  expect((await manage(["publish"])).status).toBe(0);
  const { original } = firstPhotoFor(anna, published());
  expect(original.file).not.toBe(half);
  expect(Object.keys(originalScripts())).toEqual([original.file]);
});

test("more photos than GitHub can hold are not published", async () => {
  const place = join(folder, "photos/2026/Oslo, Norway");
  mkdirSync(place, { recursive: true });
  for (let number = 0; number <= 1000; number += 1) writeFileSync(join(place, `${number}.jpg`), "");
  expect((await manage(["add", "Anna"])).stderr).toContain("1000 private photos at most");
  expect(uploads()).toEqual([]);
});

test("original that is missing at GitHub is uploaded again", async () => {
  addPhoto("2026/Oslo, Norway", "DSC00001.JPG");
  const anna = await add("Anna");
  rmSync(join(work, "originals"), { recursive: true });
  mkdirSync(join(work, "originals"));
  expect((await manage(["publish"])).status).toBe(0);
  const { original } = firstPhotoFor(anna, published());
  expect(openImage(original, publishedOriginals())).toHaveLength(original.size);
});

test("original of a deleted photo stays until the website no longer names it", async () => {
  addPhoto("2026/Oslo, Norway", "DSC00001.JPG");
  await add("Anna");
  const before = publishedOriginals();
  rmSync(join(folder, "photos/2026"), { recursive: true });
  expect((await manage(["publish"], { fails: "release upload private-photos" })).status).toBe(1);
  expect(publishedOriginals()).toEqual(before);
  expect((await manage(["publish"])).status).toBe(0);
  expect(publishedOriginals()).toEqual({});
});

test("browser opens what the script published", async ({ page }) => {
  addPhoto("2026/Köln \"Süd\", Germany", "DSC 1.JPG");
  const anna = await add("Anna");
  const files = published();
  const originals = originalScripts();
  await page.route("**/photography/private/**", (route) => route.fulfill({ body: defined(files[route.request().url().replace(/.*\//u, "")]) }));
  await page.route("https://github.com/thohlt/thohlt.github.io/releases/download/private-originals/*", (route) => route.fulfill({
    body: defined(originals[route.request().url().replace(/.*\//u, "")]), contentType: "application/octet-stream",
  }));
  await page.goto("/photos/");
  await page.locator("#enter-key").click();
  await page.locator("#private-key").fill(anna);
  await page.keyboard.press("Enter");
  await expect(page.locator("#private-state")).toHaveText("The key works. One private photo is now among the others.");
  await page.keyboard.press("Enter");
  await page.locator('.gallery [data-visibility="Private"] a').click();
  await expect(page.locator(".lightbox-caption")).toHaveText('Köln "Süd", Germany, 2026 (private)');
  await page.locator(".lightbox-original a").click();
  await page.waitForURL(/^blob:/u);
  expect(await page.evaluate(() => document.images[0]?.naturalHeight)).toBe(3000);
});

test("other users of the computer cannot see a secret in the options of a command", async () => {
  for (const command of ["openssl", "jq", "sed", "base64"]) {
    const path = spawnSync("which", [command], { encoding: "utf8" }).stdout.trim();
    writeFileSync(join(work, "bin", command), `#!/bin/sh\necho "$*" >> "$GH_WORK/options"\nexec ${path} "$@"\n`, { mode: 0o755 });
  }
  addPhoto("2026/Oslo, Norway", "DSC00001.JPG");
  const anna = await add("Anna");
  const options = readFileSync(join(work, "options"), "utf8");
  expect(options).toContain("aes-256-cbc");
  const { thumbnail, medium, large, original } = firstPhotoFor(anna, published());
  for (const secret of [anna, "Oslo", ...[thumbnail, medium, large, original].flatMap(({ key }) => [key.slice(0, 64), key.slice(64)])]) expect(options).not.toContain(secret);
});

test("nothing readable leaves the computer", async () => {
  addPhoto("2026/Oslo, Norway", "DSC00001.JPG");
  const anna = await add("Anna");
  const { [`index.json`]: index } = published();
  const originals = Object.entries(publishedOriginals()).map(([name, content]) => name + content.toString("latin1")).join("");
  const visible = readFileSync(join(work, "private-photos.tar"), "latin1") + calls().replaceAll(work, "") + originals;
  for (const secret of [anna, "Anna", "Oslo", "2026", "DSC00001", "WEBP", "JFIF", "Exif", process.env.USER ?? "Anna"]) expect(visible).not.toContain(secret);
  expect(JSON.parse(String(index))).toEqual({ ...readIndex(index) });
});

test("removed person cannot open anything that is published, and everyone else can", async () => {
  addPhoto("2026/Oslo, Norway", "DSC00001.JPG");
  const [anna, ben] = [await add("Anna"), await add("Ben")];
  const before = published();
  const oldPhoto = firstPhotoFor(ben, before);
  expect(firstPhotoFor(anna, before)).toEqual(oldPhoto);

  expect((await manage(["remove", "Ben"])).stdout).toContain("People with access: 1");
  const after = published();
  expect(photosFor(ben, after)).toBe(undefined);
  const photo = firstPhotoFor(anna, after);
  expect(openImage(photo.large, after).length).toBeGreaterThan(0);
  // Not even with what Ben kept: every file on the website has a new name and a new key.
  expect(Object.keys(after).filter((name) => name in before)).toEqual(["index.json"]);
  expect(() => openImage({ ...photo.large, key: oldPhoto.large.key }, after)).toThrow();
  expect(calls()).toContain("--clobber");
  // The copies of the site from earlier deploys.
  for (const id of [41, 42]) expect(calls()).toContain(`actions/artifacts/${id} --method DELETE`);
});

test("no key, salt or file name on the website is ever used twice", async () => {
  addPhoto("2026/Oslo, Norway", "DSC00001.JPG");
  const anna = await add("Anna");
  const seen: string[] = [];
  for (const files of [published(), await manage(["publish"]).then(published)]) {
    const { salt, access, photos } = readIndex(files["index.json"]);
    seen.push(salt, photos.slice(0, 20), ...Object.values(access).map((sealed) => sealed.slice(0, 20)));
    const { thumbnail, medium, large } = firstPhotoFor(anna, files);
    seen.push(thumbnail.key, medium.key, large.key, ...[thumbnail, medium, large].map(({ file }) => defined(files[file]).subarray(0, 16).toString("base64")));
  }
  expect(new Set(seen).size).toBe(seen.length);
});

test("keys are long, random and have a checksum that finds every typo", () => {
  const { stdout } = spawnSync("bash", ["-c", `source <(sed -n '/^create_key()/,/^}/p' "${SCRIPT}"); for i in {1..100}; do create_key; done`], { encoding: "utf8" });
  const keys = stdout.trim().split("\n");
  expect(keys).toHaveLength(100);
  expect(new Set(keys).size).toBe(keys.length);
  for (const key of keys) {
    expect(key).toMatch(/^photos_[0-9A-Za-z]{92}$/u);
    expect(problemOf(key)).toBe(undefined);
    const changed = 7 + Math.floor(Math.random() * 92);
    const other = key[changed] === "x" ? "y" : "x";
    expect(problemOf(key.slice(0, changed) + other + key.slice(changed + 1))).toBe("typo");
  }
  // Every letter and digit is used.
  expect(new Set(keys.map((key) => key.slice(7, 93)).join("")).size).toBe(62);
});

test("keys are kept where only this user of the computer can read them", async () => {
  const anna = await add("Anna Smith");
  expect(statSync(folder).mode & 0o777).toBe(0o700);
  expect(statSync(join(folder, "people.json")).mode & 0o777).toBe(0o600);
  expect((await manage(["list"])).stdout).toBe(`Anna Smith\n  ${anna}\n`);
});

test("archive with a file that the script does not make adds nothing to the website", () => {
  const name = "0123456789abcdef".repeat(2);
  const extras: Record<string, (path: string) => void> = {
    "index.html": (path) => { writeFileSync(path, "<script>alert()</script>"); },
    [`${name}.js`]: (path) => { writeFileSync(path, "alert()"); },
    "page index.json": (path) => { writeFileSync(path, "{}"); },
    folder: (path) => { mkdirSync(path); },
    ["f".repeat(32)]: (path) => { symlinkSync("index.json", path); },
  };
  for (const [extra, create] of Object.entries(extras)) {
    const source = mkdtempSync(join(work, "source-"));
    const output = join(source, "website");
    const archive = join(source, "archive.tar");
    mkdirSync(join(source, "files"));
    writeFileSync(join(source, "files/index.json"), "{}");
    writeFileSync(join(source, "files", name), "encrypted");
    const pack = (): void => { expect(spawnSync("tar", ["-cf", archive, "-C", join(source, "files"), "."]).status).toBe(0); };
    pack();
    expect(unpack(archive, output).status).toBe(0);
    expect(readdirSync(output).toSorted()).toEqual([name, "index.json"]);
    rmSync(output, { recursive: true });
    create(join(source, "files", extra));
    pack();
    const { status, stderr } = unpack(archive, output);
    expect(status, extra).toBe(1);
    expect(stderr).toContain(extra);
    expect(existsSync(output)).toBe(false);
  }
});

test("without anyone who has access, no photo is published", async () => {
  addPhoto("2026/Oslo, Norway", "DSC00001.JPG");
  await add("Anna");
  await manage(["remove", "Anna"]);
  expect(Object.keys(published())).toEqual(["index.json"]);
});

test("size of a file does not tell which photo it is", async () => {
  addPhoto("2026/Oslo, Norway", "DSC00001.JPG");
  await add("Anna");
  const { [`index.json`]: index, ...images } = published();
  expect(index).toBeTruthy();
  for (const { length } of [...Object.values(images), ...Object.values(publishedOriginals())]) expect((length - 96) % (64 * 1024)).toBe(0);
});

test("on a computer without the keys, publishing does not end everyone's access", async () => {
  const { status, stderr } = await manage(["publish"]);
  expect(status).toBe(1);
  expect(stderr).toContain("bring back your copy");
  expect(existsSync(join(work, "calls"))).toBe(false);
});

test("damaged list of people or originals stops every command that publishes", async () => {
  await add("Anna");
  rmSync(join(work, "calls"));
  for (const file of ["people.json", "originals.json"]) {
    const intact = readFileSync(join(folder, file), "utf8");
    for (const content of ["", "{", "[]"]) {
      writeFileSync(join(folder, file), content);
      for (const command of [["publish"], ["add", "Ben"], ["remove", "Anna"]]) {
        const { status, stderr } = await manage(command);
        expect(status).toBe(1);
        expect(stderr).toContain("damaged");
      }
      expect(readFileSync(join(folder, file), "utf8")).toBe(content);
    }
    writeFileSync(join(folder, file), intact);
  }
  expect(existsSync(join(work, "calls"))).toBe(false);
});

test("stopped removal says that the person still has access and lets the next command start", async () => {
  await add("Anna");
  website.removeAllListeners("request");
  const waiting = new Promise<void>((resolve) => { website.on("request", (_, response: ServerResponse) => { response.end("old"); resolve(); }); });
  const removal = manage(["remove", "Anna"]);
  await waiting;
  running.kill("SIGTERM");
  const { status, stderr } = await removal;
  expect(status).toBe(143);
  expect(stderr).toContain("Anna can still open the photos");
  expect(existsSync(join(folder, "publishing"))).toBe(false);
});

test("animation is published with the size of its first picture", async () => {
  mkdirSync(join(folder, "photos/2026/Oslo, Norway"), { recursive: true });
  magick("-size", "300x200", "xc:teal", "xc:navy", join(folder, "photos/2026/Oslo, Norway/a.webp"));
  const anna = await add("Anna");
  expect(firstPhotoFor(anna, published())).toMatchObject({ width: 300, height: 200 });
});

test("only one command publishes at a time", async () => {
  await add("Anna");
  const key = await add("Ben");
  mkdirSync(join(folder, "publishing"));
  const { status, stderr } = await manage(["remove", "Ben"]);
  expect(status).toBe(1);
  expect(stderr).toContain("still publishing");
  expect((await manage(["list"])).stdout).toContain(key);
  rmSync(join(folder, "publishing"), { recursive: true });
  expect((await manage(["remove", "Ben"])).status).toBe(0);
  expect(existsSync(join(folder, "publishing"))).toBe(false);
});

test("command ends only when the website shows the new version", async () => {
  await add("Anna");
  copyFileSync(join(work, "live.json"), join(work, "old.json"));
  website.removeAllListeners("request");
  let answers = 0;
  website.on("request", (_, response: ServerResponse) => {
    answers += 1;
    response.end(readFileSync(join(work, answers === 1 ? "old.json" : "live.json")));
  });
  expect((await manage(["remove", "Anna"])).stdout).toContain("Done");
  expect(answers).toBe(2);
});

test("mistakes are explained and publish nothing", async () => {
  await add("Anna");
  rmSync(join(work, "calls"));
  const messageFor = async (...options: string[]): Promise<string> => {
    const { status, stderr } = await manage(options);
    expect(status).toBe(1);
    expect(uploads()).toEqual([]);
    return stderr;
  };
  expect(await messageFor()).toContain("Usage");
  expect(await messageFor("constructor")).toContain("Usage");
  expect(await messageFor("add")).toContain("Usage");
  expect(await messageFor("add", "Anna")).toContain("already has access");
  expect(await messageFor("remove", "Ben")).toContain("has no access");

  mkdirSync(join(folder, "photos/Bergen, Norway"), { recursive: true });
  writeFileSync(join(folder, "photos/Bergen, Norway/a.jpg"), "");
  expect(await messageFor("publish")).toContain("is not in a folder like");
  rmSync(join(folder, "photos/Bergen, Norway"), { recursive: true });
  mkdirSync(join(folder, "photos/2026/Bergen, Norway"), { recursive: true });
  writeFileSync(join(folder, "photos/2026/Bergen, Norway/a.jpg"), "no photo");
  expect(await messageFor("publish")).toContain("cannot be read");
  // An SVG could run scripts when it is opened as an original.
  writeFileSync(join(folder, "photos/2026/Bergen, Norway/a.jpg"), '<svg xmlns="http://www.w3.org/2000/svg" width="9" height="9"/>');
  expect(await messageFor("publish")).toContain("cannot be read");
  rmSync(join(folder, "photos/2026"), { recursive: true });
  addPhoto("2026/Bergen, Norway", "DSC1.JPG");
  addPhoto("2025/Oslo, Norway", "DSC1.JPG");
  expect(await messageFor("publish")).toContain("Two photos are called");
});

test("failed removal says that the person still has access, and publishing again finishes it", async () => {
  const anna = await add("Anna");
  const { status, stdout, stderr } = await manage(["remove", "Anna"], { fails: "release upload private-photos" });
  expect(status).toBe(1);
  expect(stdout).not.toContain("Done");
  expect(stderr).toContain("no connection");
  expect(stderr).toContain("Anna can still open the photos");
  expect((await manage(["publish"])).status).toBe(0);
  expect(photosFor(anna, published())).toBe(undefined);
});

import { spawn, spawnSync } from "node:child_process";
import { createDecipheriv } from "node:crypto";
import { chmodSync, copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { delimiter, join } from "node:path";
import { expect, test } from "@playwright/test";
import { createKey, derive } from "../private-photos/seal.mjs";
import { problemOf } from "../static/js/photo-key.mjs";

const SCRIPT = new URL("../private-photos/manage.mjs", import.meta.url).pathname;
// Loaded late: only one job of the checks installs it.
const sharp = (...options) => createRequire(SCRIPT)("sharp")(...options);

test.skip(() => test.info().project.name !== "chrome-desktop", "needs no browser");

let work;
let folder;
let website;

// Stands in for the GitHub CLI: it writes down each call, keeps the uploaded file, and a deploy shows it on the website.
const GH = `#!/bin/sh
echo "$*" >> "$GH_WORK/calls"
[ "$1 $2" = "$GH_FAILS" ] && { echo "no connection" >&2; exit 1; }
case "$1 $2" in
  "release upload") cp "$4" "$GH_WORK/private-photos.tar" ;;
  "workflow run") tar -xOf "$GH_WORK/private-photos.tar" index.json > "$GH_WORK/live.json" ;;
  *"artifacts?name=github-pages"*) echo 41; echo 42 ;;
esac
exit 0
`;

test.beforeEach(async () => {
  work = mkdtempSync(join(tmpdir(), "private-photos-test-"));
  folder = join(work, "home");
  mkdirSync(join(work, "bin"));
  writeFileSync(join(work, "bin/gh"), GH);
  chmodSync(join(work, "bin/gh"), 0o755);
  website = createServer((request, response) => {
    const isIndex = request.url.startsWith("/photography/private/index.json?") && existsSync(join(work, "live.json"));
    response.end(isIndex ? readFileSync(join(work, "live.json")) : "");
  });
  await new Promise((resolve) => { website.listen(0, "127.0.0.1", resolve); });
});

test.afterEach(() => {
  website.close();
  rmSync(work, { recursive: true });
});

const addPhoto = async (place, name) => {
  mkdirSync(join(folder, "photos", place), { recursive: true });
  // Taken upright, with a place in the metadata.
  await sharp({ create: { width: 3000, height: 2000, channels: 3, background: "teal" } })
    .withExif({ IFD0: { ImageDescription: "secret place" } })
    .withMetadata({ orientation: 6 })
    .jpeg()
    .toFile(join(folder, "photos", place, name));
};

const manage = (options, { fails = "" } = {}) => new Promise((resolve) => {
  const env = {
    ...process.env,
    PATH: join(work, "bin") + delimiter + process.env.PATH,
    PRIVATE_PHOTOS_FOLDER: folder,
    PRIVATE_PHOTOS_SITE: `http://127.0.0.1:${website.address().port}`,
    GH_WORK: work,
    GH_FAILS: fails,
  };
  const script = spawn("node", [SCRIPT, ...options], { env });
  const output = { stdout: "", stderr: "" };
  for (const name of ["stdout", "stderr"]) script[name].on("data", (text) => { output[name] += text; });
  script.on("close", (status) => resolve({ status, ...output }));
});

const add = async (name) => (await manage(["add", name])).stdout.match(/^photos_\w+$/m)[0];
const calls = () => readFileSync(join(work, "calls"), "utf8");

const published = () => {
  const output = mkdtempSync(join(work, "site-"));
  expect(spawnSync("tar", ["-xf", join(work, "private-photos.tar"), "-C", output]).status).toBe(0);
  return Object.fromEntries(readdirSync(output).map((name) => [name, readFileSync(join(output, name))]));
};

const open = (key, context, sealed) => {
  const decipher = createDecipheriv("aes-256-gcm", key, sealed.subarray(0, 12));
  decipher.setAAD(Buffer.from(context)).setAuthTag(sealed.subarray(-16));
  return Buffer.concat([decipher.update(sealed.subarray(12, -16)), decipher.final()]);
};

const photosFor = (key, files) => {
  const { salt, access, photos } = JSON.parse(files["index.json"]);
  const saltBytes = Buffer.from(salt, "base64");
  const id = derive(key, saltBytes, "id", 16).toString("hex");
  if (!access[id]) return undefined;
  const listKey = open(derive(key, saltBytes, "encryption", 32), id, Buffer.from(access[id], "base64"));
  return JSON.parse(open(listKey, "photos", Buffer.from(photos, "base64")));
};

const openImage = ({ file, key, size }, files) => open(Buffer.from(key, "base64"), file, files[file]).subarray(0, size);

test("photos are published encrypted, upright, smaller and without metadata", async () => {
  await addPhoto("2025/Oslo, Norway", "DSC00002.JPG");
  await addPhoto("2026/Rügen, Germany", "DSC00001.JPG");
  const anna = await add("Anna");
  const files = published();
  expect(Object.keys(files)).toHaveLength(2 * 3 + 1);
  const photos = photosFor(anna, files);
  expect(photos.map(({ year, caption, name }) => [year, caption, name])).toEqual([["2026", "Rügen, Germany", "DSC00001"], ["2025", "Oslo, Norway", "DSC00002"]]);
  for (const { thumbnail, large, width, height } of photos) {
    expect([width, height]).toEqual([2000, 3000]);
    const [small, big] = await Promise.all([thumbnail, large].map((image) => sharp(openImage(image, files)).metadata()));
    expect([small.format, small.width, big.width, big.exif]).toEqual(["webp", 960, 2000, undefined]);
  }
  expect(calls()).toContain("workflow run deploy.yml");
});

test("originals are published encrypted and unchanged", async () => {
  await addPhoto("2026/Oslo, Norway", "DSC00001.JPG");
  const anna = await add("Anna");
  const files = published();
  const [{ original }] = photosFor(anna, files);
  expect(original.type).toBe("image/jpeg");
  expect(openImage(original, files).equals(readFileSync(join(folder, "photos/2026/Oslo, Norway/DSC00001.JPG")))).toBe(true);
});

test("nothing readable leaves the computer", async () => {
  await addPhoto("2026/Oslo, Norway", "DSC00001.JPG");
  const anna = await add("Anna");
  const { [`index.json`]: index } = published();
  const visible = readFileSync(join(work, "private-photos.tar"), "latin1") + calls().replaceAll(work, "");
  for (const secret of [anna, "Anna", "Oslo", "2026", "DSC00001", "WEBP", "JFIF", "secret place", process.env.USER ?? "Anna"]) expect(visible).not.toContain(secret);
  expect(Object.keys(JSON.parse(index))).toEqual(["salt", "access", "photos"]);
});

test("removed person cannot open anything that is published, and everyone else can", async () => {
  await addPhoto("2026/Oslo, Norway", "DSC00001.JPG");
  const [anna, ben] = [await add("Anna"), await add("Ben")];
  const before = published();
  const oldPhotos = photosFor(ben, before);
  expect(photosFor(anna, before)).toEqual(oldPhotos);

  expect((await manage(["remove", "Ben"])).stdout).toContain("People with access: 1");
  const after = published();
  expect(photosFor(ben, after)).toBe(undefined);
  const [photo] = photosFor(anna, after);
  expect(openImage(photo.large, after).length).toBeGreaterThan(0);
  // Not even with what Ben kept: every file has a new name and a new key.
  expect(Object.keys(after).filter((name) => name in before)).toEqual(["index.json"]);
  expect(() => openImage({ ...photo.large, key: oldPhotos[0].large.key }, after)).toThrow();
  expect(calls()).toContain("--clobber");
  // The copies of the site from earlier deploys.
  for (const id of [41, 42]) expect(calls()).toContain(`actions/artifacts/${id} --method DELETE`);
});

test("no key, salt or IV is ever used twice", async () => {
  await addPhoto("2026/Oslo, Norway", "DSC00001.JPG");
  const anna = await add("Anna");
  const seen = [];
  for (const files of [published(), await manage(["publish"]) && published()]) {
    const { salt, access, photos } = JSON.parse(files["index.json"]);
    seen.push(salt, photos.slice(0, 16), ...Object.values(access).map((sealed) => sealed.slice(0, 16)));
    for (const { thumbnail, large, original } of photosFor(anna, files)) seen.push(thumbnail.key, large.key, original.key, ...[thumbnail, large, original].map(({ file }) => files[file].subarray(0, 12).toString("base64")));
  }
  expect(new Set(seen).size).toBe(seen.length);
});

test("keys are long, random and have a checksum that finds every typo", () => {
  const keys = Array.from({ length: 200 }, createKey);
  expect(new Set(keys).size).toBe(keys.length);
  for (const key of keys) {
    expect(key).toMatch(/^photos_[0-9A-Za-z]{92}$/);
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
  expect((await manage(["list"])).stdout).toBe(`Anna Smith\n  https://thilohohlt.com/photography/#key=${anna}\n`);
});

test("without anyone who has access, no photo is published", async () => {
  await addPhoto("2026/Oslo, Norway", "DSC00001.JPG");
  await add("Anna");
  await manage(["remove", "Anna"]);
  expect(Object.keys(published())).toEqual(["index.json"]);
});

test("size of a file does not tell which photo it is", async () => {
  await addPhoto("2026/Oslo, Norway", "DSC00001.JPG");
  await add("Anna");
  const { [`index.json`]: index, ...images } = published();
  expect(index).toBeTruthy();
  for (const { length } of Object.values(images)) expect((length - 28) % (64 * 1024)).toBe(0);
});

test("on a computer without the keys, publishing does not end everyone's access", async () => {
  const { status, stderr } = await manage(["publish"]);
  expect(status).toBe(1);
  expect(stderr).toContain("bring back your copy");
  expect(existsSync(join(work, "calls"))).toBe(false);
});

test("only one command publishes at a time", async () => {
  await add("Anna");
  const key = await add("Ben");
  writeFileSync(join(folder, "publishing"), "");
  const { status, stderr } = await manage(["remove", "Ben"]);
  expect(status).toBe(1);
  expect(stderr).toContain("still publishing");
  expect((await manage(["list"])).stdout).toContain(key);
  rmSync(join(folder, "publishing"));
  expect((await manage(["remove", "Ben"])).status).toBe(0);
  expect(existsSync(join(folder, "publishing"))).toBe(false);
});

test("command ends only when the website shows the new version", async () => {
  await add("Anna");
  copyFileSync(join(work, "live.json"), join(work, "old.json"));
  website.removeAllListeners("request");
  let answers = 0;
  website.on("request", (request, response) => {
    answers += 1;
    response.end(readFileSync(join(work, answers === 1 ? "old.json" : "live.json")));
  });
  expect((await manage(["remove", "Anna"])).stdout).toContain("Done");
  expect(answers).toBe(2);
});

test("mistakes are explained and publish nothing", async () => {
  await add("Anna");
  rmSync(join(work, "calls"));
  const messageFor = async (...options) => {
    const { status, stderr } = await manage(options);
    expect(status).toBe(1);
    expect(existsSync(join(work, "calls"))).toBe(false);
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
  await addPhoto("2026/Bergen, Norway", "DSC1.JPG");
  await addPhoto("2025/Oslo, Norway", "DSC1.JPG");
  expect(await messageFor("publish")).toContain("Two photos are called");
});

test("failed removal says that the person still has access, and publishing again finishes it", async () => {
  const anna = await add("Anna");
  const { status, stdout, stderr } = await manage(["remove", "Anna"], { fails: "release upload" });
  expect(status).toBe(1);
  expect(stdout).not.toContain("Done");
  expect(stderr).toContain("no connection");
  expect(stderr).toContain("Anna can still open the photos");
  expect((await manage(["publish"])).status).toBe(0);
  expect(photosFor(anna, published())).toBe(undefined);
});

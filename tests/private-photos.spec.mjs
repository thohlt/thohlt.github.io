import { execFileSync, spawnSync } from "node:child_process";
import { createDecipheriv, randomBytes } from "node:crypto";
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "@playwright/test";
import { derive, indexName } from "../private-photos/seal.mjs";

const SCRIPT = new URL("../private-photos/encrypt.mjs", import.meta.url).pathname;
// Loaded late: only one job of the checks installs it.
const sharp = (...options) => createRequire(SCRIPT)("sharp")(...options);

test.skip(() => test.info().project.name !== "chrome-desktop", "needs no browser");

let work;

test.beforeEach(() => { work = mkdtempSync(join(tmpdir(), "private-photos-")); });

test.afterEach(() => rmSync(work, { recursive: true }));

const addPhoto = async (folder, name) => {
  mkdirSync(join(work, "photos", folder), { recursive: true });
  // Taken upright, with a place in the metadata.
  await sharp({ create: { width: 3000, height: 2000, channels: 3, background: "teal" } })
    .withExif({ IFD0: { ImageDescription: "secret place" } })
    .withMetadata({ orientation: 6 })
    .jpeg()
    .toFile(join(work, "photos", folder, name));
};

const writePeople = (keys) => writeFileSync(join(work, "people.md"), keys.map((key, index) => `- Person ${index}: https://thilohohlt.com/photography/#key=${key.toString("base64url")}\n`).join(""));

const encrypt = (output) => execFileSync("node", [SCRIPT, work, join(work, output)], { encoding: "utf8" });
const read = (output, name) => readFileSync(join(work, output, name));

const open = (key, file) => {
  const decipher = createDecipheriv("aes-256-gcm", key, file.subarray(0, 12));
  decipher.setAuthTag(file.subarray(-16));
  return Buffer.concat([decipher.update(file.subarray(12, -16)), decipher.final()]);
};

const openIndex = (output, personKey) => {
  const { key, photos } = JSON.parse(open(derive(personKey, "encryption"), read(output, indexName(personKey))));
  return { key: Buffer.from(key, "base64url"), photos };
};

test("photos are published encrypted, upright, smaller and without metadata", async () => {
  const [anna, ben] = [randomBytes(16), randomBytes(16)];
  writePeople([anna, ben]);
  await addPhoto("2025/Oslo, Norway", "DSC00002.JPG");
  await addPhoto("2026/Rügen, Germany", "DSC00001.JPG");
  const log = encrypt("out");

  expect(readdirSync(join(work, "out"))).toHaveLength(2 + 2);
  expect(log).toContain("2 private photos for 2 people");
  expect(log).not.toMatch(/Oslo|Rügen|DSC|Person/);
  const { key, photos } = openIndex("out", anna);
  expect(openIndex("out", ben)).toEqual({ key, photos });
  expect(photos.map(({ year, caption, name }) => [year, caption, name])).toEqual([["2026", "Rügen, Germany", "DSC00001"], ["2025", "Oslo, Norway", "DSC00002"]]);
  for (const { thumbnail, large, width, height } of photos) {
    expect([width, height]).toEqual([2000, 3000]);
    const [small, big] = await Promise.all([thumbnail, large].map((name) => sharp(open(key, read("out", name))).metadata()));
    expect([small.format, small.width, big.width, big.exif]).toEqual(["webp", 960, 2000, undefined]);
  }
});

test("same people and photos give the same files, and a removed person cannot open the new ones", async () => {
  const [anna, ben] = [randomBytes(16), randomBytes(16)];
  await addPhoto("2026/Oslo, Norway", "DSC00001.JPG");
  writePeople([anna, ben]);
  encrypt("first");
  encrypt("second");
  const files = readdirSync(join(work, "first"));
  expect(readdirSync(join(work, "second"))).toEqual(files);
  for (const name of files) expect(read("second", name).equals(read("first", name))).toBe(true);

  writePeople([anna]);
  encrypt("third");
  const { key: oldKey } = openIndex("first", ben);
  const { key, photos } = openIndex("third", anna);
  expect(readdirSync(join(work, "third"))).not.toContain(indexName(ben));
  expect(() => open(oldKey, read("third", photos[0].large))).toThrow();
  expect(() => open(key, read("third", photos[0].large))).not.toThrow();
});

test("nothing is published while no one has a key", async () => {
  await addPhoto("2026/Oslo, Norway", "DSC00001.JPG");
  writeFileSync(join(work, "people.md"), "# People\n");
  encrypt("out");
  expect(readdirSync(work)).not.toContain("out");
});

test("people can be added before the first photo", () => {
  const anna = randomBytes(16);
  writePeople([anna]);
  encrypt("out");
  expect(openIndex("out", anna).photos).toEqual([]);
});

test("mistakes stop the deploy without names in its public log", async () => {
  writePeople([randomBytes(16)]);
  const messageFor = async (folder, content) => {
    mkdirSync(join(work, "photos", folder), { recursive: true });
    const file = join(work, "photos", folder, "DSC00009.JPG");
    writeFileSync(file, content);
    const { status, stdout, stderr } = spawnSync("node", [SCRIPT, work, join(work, "out")], { encoding: "utf8" });
    rmSync(join(work, "photos"), { recursive: true });
    expect(status).toBe(1);
    expect(stdout + stderr).not.toMatch(/Bergen|DSC/);
    return stderr;
  };
  expect(await messageFor("Bergen, Norway", "")).toContain("outside a folder like");
  expect(await messageFor("2026/Bergen, Norway", "no photo")).toContain("Photo number 1 cannot be read");
});

// Usage: node encrypt.mjs <folder with people.md and photos/> <output folder>
// Runs in the public log of the deploy: it must not print names, places or file names.
import { mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import { join, parse, sep } from "node:path";
import sharp from "sharp";
import { KEY_LENGTH, derive, indexName, photoSecret, seal, sealIndex } from "./seal.mjs";

const THUMBNAIL = { width: 960, quality: 70 };
const LARGE = { width: 2560, quality: 75 };
// GitHub Pages allows 1 GB for the whole site.
const MAX_BYTES = 700 * 1000 ** 2;

const [source, output] = process.argv.slice(2);

const fail = (message) => {
  console.error(`::error::${message}`);
  process.exit(1);
};

const readKeys = async () => {
  const people = await readFile(join(source, "people.md"), "utf8");
  return [...people.matchAll(/#key=([\w-]+)/g)].map(([, key], index) => {
    const bytes = Buffer.from(key, "base64url");
    if (bytes.length !== KEY_LENGTH) fail(`Key number ${index + 1} in people.md is not complete.`);
    return bytes;
  });
};

// photos/2026/Oslo, Norway/DSC01234.JPG
const describe = (path) => {
  const [year, caption, file, ...rest] = path.normalize("NFC").split(sep);
  return /^\d{4}$/.test(year) && file && !rest.length ? { year, caption, name: parse(file).name } : undefined;
};

const newestFirst = (a, b) => b.year.localeCompare(a.year) || b.name.localeCompare(a.name, "en", { numeric: true });

const listPhotos = async () => {
  const folder = join(source, "photos");
  // Git keeps no empty folders, so without photos there is none.
  const entries = await readdir(folder, { recursive: true, withFileTypes: true }).catch(() => []);
  const paths = entries.filter((entry) => entry.isFile() && !entry.name.startsWith(".")).map((entry) => join(entry.parentPath, entry.name));
  const photos = paths.map((path) => ({ path, ...describe(path.slice(folder.length + 1)) }));
  const misplaced = photos.filter(({ year }) => !year).length;
  if (misplaced) fail(`Photos outside a folder like "photos/2026/Oslo, Norway": ${misplaced}.`);
  if (new Set(photos.map(({ name }) => name)).size < photos.length) fail("Two photos have the same file name.");
  return photos.sort(newestFirst);
};

// Leaves out all metadata, such as the place where it was taken.
const resize = (path, { width, quality }) => sharp(path)
  .autoOrient()
  .resize({ width, withoutEnlargement: true })
  .webp({ quality, effort: 6 })
  .toBuffer({ resolveWithObject: true });

const keys = await readKeys();
const secret = photoSecret(keys);
let bytes = 0;

const publish = async (name, content) => {
  bytes += content.length;
  if (bytes > MAX_BYTES) fail("The private photos are too large for GitHub Pages.");
  await writeFile(join(output, name), content);
};

const publishImage = async (image) => {
  const name = derive(Buffer.concat([secret, image]), "file name", 16).toString("base64url");
  await publish(name, seal(secret, image));
  return name;
};

const publishPhoto = async ({ path, year, caption, name }, index) => {
  const [thumbnail, large] = await Promise.all([resize(path, THUMBNAIL), resize(path, LARGE)])
    .catch(() => fail(`Photo number ${index + 1} cannot be read. JPEG, PNG and WebP work.`));
  return {
    name, year, caption,
    width: large.info.width,
    height: large.info.height,
    thumbnail: await publishImage(thumbnail.data),
    large: await publishImage(large.data),
  };
};

if (!keys.length) {
  console.log("No one has a key, so no private photos are published.");
} else {
  await mkdir(output, { recursive: true });
  const photos = [];
  for (const [index, photo] of (await listPhotos()).entries()) photos.push(await publishPhoto(photo, index));
  for (const key of keys) await publish(indexName(key), sealIndex(key, secret, photos));
  console.log(`Published ${photos.length} private photos for ${keys.length} people, ${Math.round(bytes / 1000 ** 2)} MB.`);
}

import { mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import { join, parse, sep } from "node:path";
import sharp from "sharp";
import { sealImage, sealIndex } from "./seal.mjs";

const THUMBNAIL = { width: 960, quality: 70 };
const LARGE = { width: 2560, quality: 75 };
// Not SVG, which could run scripts when it is opened as an original.
const TYPES = { jpeg: "image/jpeg", png: "image/png", webp: "image/webp" };
// GitHub Pages allows 1 GB for the whole site.
const MAX_BYTES = 800 * 1000 ** 2;

// 2026/Oslo, Norway/DSC01234.JPG
const describe = (path) => {
  const [year, caption, file, ...rest] = path.normalize("NFC").split(sep);
  if (!/^\d{4}$/.test(year) || !file || rest.length) throw new Error(`"${path}" is not in a folder like "photos/2026/Oslo, Norway".`);
  return { year, caption, name: parse(file).name };
};

const newestFirst = (a, b) => b.year.localeCompare(a.year) || b.name.localeCompare(a.name, "en", { numeric: true });

const listPhotos = async (folder) => {
  const entries = await readdir(folder, { recursive: true, withFileTypes: true });
  const paths = entries.filter((entry) => entry.isFile() && !entry.name.startsWith(".")).map((entry) => join(entry.parentPath, entry.name));
  const photos = paths.map((path) => ({ path, ...describe(path.slice(folder.length + 1)) }));
  const names = photos.map(({ name }) => name);
  const repeated = names.find((name, index) => names.indexOf(name) !== index);
  if (repeated) throw new Error(`Two photos are called "${repeated}".`);
  return photos.sort(newestFirst);
};

// Leaves out all metadata, such as the place where it was taken. Only the original keeps it.
const resize = (path, { width, quality }) => sharp(path)
  .autoOrient()
  .resize({ width, withoutEnlargement: true })
  .webp({ quality, effort: 6 })
  .toBuffer({ resolveWithObject: true });

const prepare = async (path) => {
  try {
    const { format } = await sharp(path).metadata();
    if (!TYPES[format]) throw new Error("Browsers do not show it.");
    const [thumbnail, large] = await Promise.all([resize(path, THUMBNAIL), resize(path, LARGE)]);
    return { thumbnail, large, original: await readFile(path), type: TYPES[format] };
  } catch {
    throw new Error(`"${path}" cannot be read. JPEG, PNG and WebP work.`);
  }
};

// Writes the encrypted photos and the list of them into the folder `output`, for everyone whose key is in `keys`.
export const encryptPhotos = async (folder, keys, output) => {
  let bytes = 0;
  const publishImage = async (image) => {
    const { content, ...access } = sealImage(image);
    bytes += content.length;
    if (bytes > MAX_BYTES) throw new Error(`The photos are too large for GitHub Pages: together they can have ${MAX_BYTES / 1000 ** 2} MB.`);
    await writeFile(join(output, access.file), content);
    return access;
  };
  const publishPhoto = async ({ path, ...description }) => {
    const { thumbnail, large, original, type } = await prepare(path);
    return {
      ...description,
      width: large.info.width,
      height: large.info.height,
      thumbnail: await publishImage(thumbnail.data),
      large: await publishImage(large.data),
      original: { ...await publishImage(original), type },
    };
  };

  await mkdir(output, { recursive: true });
  const photos = [];
  // Without anyone who may see them, none leaves this computer.
  for (const photo of keys.length ? await listPhotos(folder) : []) photos.push(await publishPhoto(photo));
  await writeFile(join(output, "index.json"), sealIndex(keys, photos));
  return photos.length;
};

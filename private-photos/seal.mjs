// The format of the encrypted files. static/js/private-photos.mjs opens them.
import { createCipheriv, hkdfSync, randomBytes, randomInt } from "node:crypto";
import { ALPHABET, PREFIX, RANDOM_LENGTH, checksum } from "../static/js/photo-key.mjs";

const SIZE_STEP = 64 * 1024;

export const createKey = () => {
  const start = PREFIX + Array.from({ length: RANDOM_LENGTH }, () => ALPHABET[randomInt(ALPHABET.length)]).join("");
  return start + checksum(start);
};

export const derive = (key, salt, purpose, length) => Buffer.from(hkdfSync("sha512", key, salt, purpose, length));

// The context is authenticated too, so no part can be passed off as another.
export const seal = (key, context, content) => {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv).setAAD(Buffer.from(context));
  return Buffer.concat([iv, cipher.update(content), cipher.final(), cipher.getAuthTag()]);
};

// Every photo gets a name and a key of its own. The key is in the list of photos.
// It is filled up with zeros, because its exact size would tell which photo it is.
export const sealImage = (image) => {
  const file = randomBytes(16).toString("hex");
  const key = randomBytes(32);
  const padding = Buffer.alloc(SIZE_STEP - (image.length % SIZE_STEP));
  return { file, key: key.toString("base64"), size: image.length, content: seal(key, file, Buffer.concat([image, padding])) };
};

// The list has a new key each time, and everyone with access gets that key, encrypted with their own.
export const sealIndex = (keys, photos) => {
  const salt = randomBytes(32);
  const listKey = randomBytes(32);
  const access = keys.map((key) => {
    const id = derive(key, salt, "id", 16).toString("hex");
    return [id, seal(derive(key, salt, "encryption", 32), id, listKey).toString("base64")];
  });
  // In random order of the ids, not in the order in which people were added.
  access.sort(([a], [b]) => (a < b ? -1 : 1));
  return JSON.stringify({
    salt: salt.toString("base64"),
    access: Object.fromEntries(access),
    photos: seal(listKey, "photos", JSON.stringify(photos)).toString("base64"),
  });
};

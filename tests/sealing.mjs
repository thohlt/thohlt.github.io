// The format of the encrypted photos, written with Node.js: the counterpart of private-photos/manage.sh and
// static/js/private-photos.mjs for the tests.
import { createCipheriv, createDecipheriv, createHmac, hkdfSync, pbkdf2Sync, randomBytes, timingSafeEqual } from "node:crypto";
import { PREFIX, checksum } from "../static/js/photo-key.mjs";

const SIZE_STEP = 64 * 1024;

export const createKey = () => {
  const start = PREFIX + randomBytes(43).toString("hex");
  return start + checksum(start);
};

export const derive = (key, salt, purpose) => Buffer.from(hkdfSync("sha512", key, salt, purpose, 64));
export const idOf = (key, salt) => derive(key, salt, "id").toString("hex", 0, 16);

const sign = (secret, context, box) => createHmac("sha512", Buffer.from(secret.slice(0, 64), "hex")).update(`${context}\n`).update(box).digest();

const cipherOptions = (secret, salt) => {
  const bytes = pbkdf2Sync(secret.slice(64), salt, 10000, 48, "sha512");
  return ["aes-256-cbc", bytes.subarray(0, 32), bytes.subarray(32)];
};

export const seal = (secret, context, content) => {
  const salt = randomBytes(8);
  const cipher = createCipheriv(...cipherOptions(secret, salt));
  const box = Buffer.concat([Buffer.from("Salted__"), salt, cipher.update(content), cipher.final()]);
  return Buffer.concat([box, sign(secret, context, box)]);
};

export const open = (secret, context, sealed) => {
  const box = sealed.subarray(0, -64);
  if (!timingSafeEqual(sign(secret, context, box), sealed.subarray(-64))) throw new Error("Wrong signature");
  const decipher = createDecipheriv(...cipherOptions(secret, box.subarray(8, 16)));
  return Buffer.concat([decipher.update(box.subarray(16)), decipher.final()]);
};

export const sealImage = (image) => {
  const file = randomBytes(16).toString("hex");
  const key = randomBytes(64).toString("hex");
  const padding = Buffer.alloc(SIZE_STEP - (image.length % SIZE_STEP));
  return { file, key, size: image.length, type: "image/webp", content: seal(key, file, Buffer.concat([image, padding])) };
};

export const sealIndex = (keys, photos) => {
  const salt = randomBytes(32);
  const secret = randomBytes(64).toString("hex");
  const access = keys.map((key) => {
    const id = idOf(key, salt);
    return [id, seal(derive(key, salt, "encryption").toString("hex"), id, secret).toString("base64")];
  });
  return JSON.stringify({
    salt: salt.toString("base64"),
    access: Object.fromEntries(access),
    photos: seal(secret, "photos", JSON.stringify(photos)).toString("base64"),
  });
};

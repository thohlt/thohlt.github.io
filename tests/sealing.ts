// The format of the encrypted photos, written with Node.js: the counterpart of private-photos/manage.sh and
// ts/js/private-photos.mts for the tests.
import { createCipheriv, createDecipheriv, createHmac, hkdfSync, pbkdf2Sync, randomBytes, timingSafeEqual } from "node:crypto";
import { textIn, valueIn } from "../public/js/data.mjs";
import { PREFIX, checksum } from "../public/js/photo-key.mjs";
import type { SealedFile } from "../ts/js/photo-index.mts";

export interface PrivateIndex {
  salt: string;
  access: Record<string, string>;
  photos: string;
}

export const readIndex = (content: string | Buffer | undefined): PrivateIndex => {
  const index: unknown = JSON.parse(String(content));
  const access = valueIn(index, "access") ?? {};
  return {
    salt: textIn(index, "salt"),
    access: Object.fromEntries(Object.keys(access).map((id) => [id, textIn(access, id)])),
    photos: textIn(index, "photos"),
  };
};

const SIZE_STEP = 64 * 1024;

export const createKey = (): string => {
  const start = PREFIX + randomBytes(43).toString("hex");
  return start + checksum(start);
};

export const derive = (key: string, salt: Buffer, purpose: string): Buffer<ArrayBuffer> => Buffer.from(hkdfSync("sha512", key, salt, purpose, 64));
export const idOf = (key: string, salt: Buffer): string => derive(key, salt, "id").toString("hex", 0, 16);

const sign = (secret: string, context: string, box: Buffer): Buffer => createHmac("sha512", Buffer.from(secret.slice(0, 64), "hex")).update(`${context}\n`).update(box).digest();

const cipherOptions = (secret: string, salt: Buffer): readonly ["aes-256-cbc", Buffer, Buffer] => {
  const bytes = pbkdf2Sync(secret.slice(64), salt, 10_000, 48, "sha512");
  return ["aes-256-cbc", bytes.subarray(0, 32), bytes.subarray(32)];
};

export const seal = (secret: string, context: string, content: string | Buffer): Buffer<ArrayBuffer> => {
  const salt = randomBytes(8);
  const cipher = createCipheriv(...cipherOptions(secret, salt));
  const box = Buffer.concat([Buffer.from("Salted__"), salt, cipher.update(content), cipher.final()]);
  return Buffer.concat([box, sign(secret, context, box)]);
};

export const open = (secret: string, context: string, sealed: Buffer): Buffer<ArrayBuffer> => {
  const box = sealed.subarray(0, -64);
  if (!timingSafeEqual(sign(secret, context, box), sealed.subarray(-64))) throw new Error("Wrong signature");
  const decipher = createDecipheriv(...cipherOptions(secret, box.subarray(8, 16)));
  return Buffer.concat([decipher.update(box.subarray(16)), decipher.final()]);
};

export const sealFile = (image: Buffer, type = "image/webp"): SealedFile & { content: Buffer } => {
  const file = randomBytes(16).toString("hex");
  const key = randomBytes(64).toString("hex");
  const padding = Buffer.alloc(SIZE_STEP - (image.length % SIZE_STEP));
  return { file, key, size: image.length, type, content: seal(key, file, Buffer.concat([image, padding])) };
};

export const sealIndex = (keys: string[], photos: readonly object[]): string => {
  const salt = randomBytes(32);
  const secret = randomBytes(64).toString("hex");
  const access = keys.map((key): [string, string] => {
    const id = idOf(key, salt);
    return [id, seal(derive(key, salt, "encryption").toString("hex"), id, secret).toString("base64")];
  });
  const index: PrivateIndex = {
    salt: salt.toString("base64"),
    access: Object.fromEntries(access),
    photos: seal(secret, "photos", JSON.stringify(photos)).toString("base64"),
  };
  return JSON.stringify(index);
};

// The format of the encrypted files. static/js/private-photos.mjs opens them.
import { createCipheriv, createHmac, hkdfSync } from "node:crypto";

export const KEY_LENGTH = 16;
const IV_LENGTH = 12;

export const derive = (secret, purpose, length = 32) => Buffer.from(hkdfSync("sha256", secret, "", purpose, length));

// The same content gives the same file, so a deploy uploads only what changed.
// The IV depends on the whole content, so none is ever used for two different ones.
export const seal = (secret, content) => {
  const iv = createHmac("sha256", derive(secret, "iv")).update(content).digest().subarray(0, IV_LENGTH);
  const cipher = createCipheriv("aes-256-gcm", derive(secret, "encryption"), iv);
  return Buffer.concat([iv, cipher.update(content), cipher.final(), cipher.getAuthTag()]);
};

export const indexName = (personKey) => derive(personKey, "file name", 16).toString("base64url");

// Changes when someone is added or removed, so a removed person cannot open what is published later.
export const photoSecret = (personKeys) => derive(Buffer.concat([...personKeys].sort(Buffer.compare)), "photos");

export const sealIndex = (personKey, secret, photos) => {
  const index = { key: derive(secret, "encryption").toString("base64url"), photos };
  return seal(personKey, Buffer.from(JSON.stringify(index)));
};

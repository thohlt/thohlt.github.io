// The keys for private photos: a prefix, 86 random characters (512 bits) and a checksum that finds typos.
// private-photos/manage.sh makes them.
export const PREFIX = "photos_";
const ALPHABET = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz";
const RANDOM_LENGTH = 86;
const CHECKSUM_LENGTH = 6;
export const KEY_LENGTH = PREFIX.length + RANDOM_LENGTH + CHECKSUM_LENGTH;

const crc32 = (text: string): number => {
  let crc = 0xFF_FF_FF_FF;
  for (const character of text) {
    crc ^= character.charCodeAt(0);
    for (let bit = 0; bit < 8; bit += 1) crc = (crc >>> 1) ^ ((crc & 1) === 1 ? 0xED_B8_83_20 : 0);
  }
  return (crc ^ 0xFF_FF_FF_FF) >>> 0;
};

export const checksum = (text: string): string => {
  let rest = crc32(text);
  let digits = "";
  while (digits.length < CHECKSUM_LENGTH) {
    digits = ALPHABET.charAt(rest % ALPHABET.length) + digits;
    rest = Math.floor(rest / ALPHABET.length);
  }
  return digits;
};

// Without the spaces and line breaks that a messenger may have added.
export const cleanKey = (text: string): string => text.replaceAll(/\s/gu, "");

export type KeyProblem = "prefix" | "characters" | "short" | "long" | "typo";

// What is wrong with a key as far as it is typed, or nothing.
export const problemOf = (key: string): KeyProblem | undefined => {
  const start = key.slice(0, PREFIX.length);
  if (!PREFIX.startsWith(start)) return "prefix";
  if (/[^0-9A-Za-z]/u.test(key.slice(PREFIX.length))) return "characters";
  if (key.length < KEY_LENGTH) return "short";
  if (key.length > KEY_LENGTH) return "long";
  if (checksum(key.slice(0, -CHECKSUM_LENGTH)) !== key.slice(-CHECKSUM_LENGTH)) return "typo";
  return undefined;
};

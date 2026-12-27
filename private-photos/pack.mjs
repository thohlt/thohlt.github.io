import { appendFile, readFile, readdir, writeFile } from "node:fs/promises";
import { join } from "node:path";

const BLOCK = 512;

const octal = (number, length) => `${number.toString(8).padStart(length - 1, "0")}\0`;

// https://pubs.opengroup.org/onlinepubs/9799919799/utilities/pax.html, "ustar Interchange Format"
const header = (name, size) => {
  const block = Buffer.alloc(BLOCK);
  block.write(name, 0);
  block.write(octal(0o644, 8), 100);
  block.write(octal(size, 12), 124);
  block.write(octal(0, 12), 136);
  block.write(" ".repeat(8), 148);
  block.write("0", 156);
  block.write("ustar\x0000", 257);
  const sum = block.reduce((total, byte) => total + byte, 0);
  block.write(`${octal(sum, 7)} `, 148);
  return block;
};

// Not with `tar`, which adds the name of the user on this computer.
export const pack = async (folder, archive) => {
  await writeFile(archive, "");
  for (const name of await readdir(folder)) {
    const content = await readFile(join(folder, name));
    const padding = Buffer.alloc((BLOCK - (content.length % BLOCK)) % BLOCK);
    await appendFile(archive, Buffer.concat([header(name, content.length), content, padding]));
  }
  await appendFile(archive, Buffer.alloc(2 * BLOCK));
};

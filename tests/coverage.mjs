// Fails if a function in static/js was never called in the tests run with COVERAGE=1.
import { readFileSync, readdirSync } from "node:fs";

const folder = new URL("coverage/", import.meta.url);
const sources = new URL("../static/js/", import.meta.url);
const calls = new Map();

for (const file of readdirSync(folder)) {
  for (const { url, functions } of JSON.parse(readFileSync(new URL(file, folder), "utf8"))) {
    const name = url.match(/\/js\/([\w-]+\.mjs)/)?.[1];
    if (!name) continue;
    const counts = calls.get(name) ?? calls.set(name, new Map()).get(name);
    for (const { ranges } of functions) {
      const [{ startOffset, count }] = ranges;
      counts.set(startOffset, (counts.get(startOffset) ?? 0) + count);
    }
  }
}

const untested = readdirSync(sources).filter((name) => name.endsWith(".mjs") && !name.startsWith("fuse")).flatMap((name) => {
  const source = readFileSync(new URL(name, sources), "utf8");
  if (!calls.has(name)) return [`${name}: never loaded`];
  return [...calls.get(name)].filter(([, count]) => !count).map(([offset]) => {
    const line = source.slice(0, offset).split("\n").length;
    return `static/js/${name}:${line}  ${source.split("\n")[line - 1].trim()}`;
  });
});

console.log(untested.length ? `Functions no test calls:\n${untested.join("\n")}` : "Tests call every function in static/js.");
process.exit(untested.length ? 1 : 0);

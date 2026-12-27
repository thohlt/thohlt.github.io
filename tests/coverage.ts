// Fails if a function in ts/js was never called in the tests run with COVERAGE=1.
import { readFileSync, readdirSync } from "node:fs";
import { listOf, numberIn, textIn, valueIn } from "../public/js/data.mjs";

interface Range {
  start: number;
  count: number;
}

interface Script {
  name: string;
  functions: Range[];
}

const folder = new URL("coverage/", import.meta.url);
const sources = new URL("../public/js/", import.meta.url);

// The first range of a function is all of it, the others are parts that ran more or less often.
const functionFrom = (data: unknown): Range => {
  const [whole] = listOf(valueIn(data, "ranges"), (range) => ({ start: numberIn(range, "startOffset"), count: numberIn(range, "count") }));
  if (whole) return whole;
  throw new Error("A function has no range");
};

const scriptFrom = (data: unknown): Script => ({
  name: /\/js\/([\w-]+\.mjs)/u.exec(textIn(data, "url"))?.[1] ?? "",
  functions: listOf(valueIn(data, "functions"), functionFrom),
});

const scripts = readdirSync(folder).flatMap((file) => listOf(JSON.parse(readFileSync(new URL(file, folder), "utf8")), scriptFrom));

const untested = readdirSync(sources).filter((name) => name.endsWith(".mjs") && !name.startsWith("fuse")).flatMap((name) => {
  const source = readFileSync(new URL(name, sources), "utf8");
  const calls = new Map<number, number>();
  for (const { start, count } of scripts.filter((script) => script.name === name).flatMap(({ functions }) => functions)) {
    calls.set(start, (calls.get(start) ?? 0) + count);
  }
  if (calls.size === 0) return [`${name}: never loaded`];
  return [...calls].filter(([, count]) => count === 0).map(([start]) => {
    const line = source.slice(0, start).split("\n").length;
    return `ts/js/${name.replace(".mjs", ".mts")}:${line}  ${source.split("\n")[line - 1]?.trim() ?? ""}`;
  });
});

console.log(untested.length > 0 ? `Functions no test calls:\n${untested.join("\n")}` : "Tests call every function in ts/js.");
process.exitCode = untested.length > 0 ? 1 : 0;

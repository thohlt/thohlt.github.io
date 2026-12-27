#!/usr/bin/env -S node --disable-warning=ExperimentalWarning
// Writes the scripts of the site from ts/ to the same place in static/, without their types. Everything else stays as it is.
// With --watch, does it again whenever one changes.
import { cpSync, mkdirSync, readFileSync, readdirSync, rmSync, watch, writeFileSync } from "node:fs";
import { stripTypeScriptTypes } from "node:module";
import { dirname, join, relative } from "node:path";

const SOURCES = join(import.meta.dirname, "ts");
const OUTPUT = join(import.meta.dirname, "static");
const INLINE = join("js", "inline");
const INLINE_TEMPLATE = join(import.meta.dirname, "templates/components/inline_script.html");

const build = (file: string): void => {
  const source = join(SOURCES, file);
  const output = join(OUTPUT, file).replace(/ts$/u, "js");
  mkdirSync(dirname(output), { recursive: true });
  if (file.endsWith("ts")) writeFileSync(output, stripTypeScriptTypes(readFileSync(source, "utf8")));
  else cpSync(source, output);
};

const isScript = (file: string): boolean => /\.m?[jt]s$/u.test(file) && !/\.d\.m?ts$/u.test(file);

const rebuild = (file: string): void => {
  try {
    build(file);
    // "zola serve" puts an inline script into the pages only when a template is saved.
    if (dirname(file) === INLINE) writeFileSync(INLINE_TEMPLATE, readFileSync(INLINE_TEMPLATE));
  } catch (error) {
    console.error(`${file}:`, error);
  }
};

// All of static/js/ comes from here, so nothing is left of a script that was renamed or deleted.
rmSync(join(OUTPUT, "js"), { recursive: true, force: true });
readdirSync(SOURCES, { recursive: true, encoding: "utf8" }).filter(isScript).forEach(build);

if (process.argv.includes("--watch")) {
  const folders = readdirSync(SOURCES, { recursive: true, withFileTypes: true }).filter((entry) => entry.isDirectory());
  // Not with "recursive", which on Linux loses every file that an editor saves by replacing it.
  for (const folder of [SOURCES, ...folders.map(({ parentPath, name }) => join(parentPath, name))]) {
    watch(folder, (_, name) => {
      if (name !== null && isScript(name)) rebuild(relative(SOURCES, join(folder, name)));
    });
  }
}

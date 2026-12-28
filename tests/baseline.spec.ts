import { readFileSync, readdirSync } from "node:fs";
import { expect, test } from "@playwright/test";
import { features } from "web-features";
import { EXCEPTIONS, tooNew } from "./baseline.ts";
import { PUBLIC, paths } from "./site.ts";

test.skip(() => test.info().project.name !== "chrome-desktop", "the files are the same in every browser");

test("HTML is widely available", async ({ page }) => {
  await page.goto("/");
  const used = await page.evaluate(async (addresses) => {
    const pages = await Promise.all(addresses.map(async (address) => new DOMParser().parseFromString(await (await fetch(address)).text(), "text/html")));
    return pages.flatMap((document) => [...document.querySelectorAll("*")]).flatMap(({ localName, attributes }) => [
      `elements.${localName}`,
      ...[...attributes].flatMap(({ name, value }) => ["global_attributes", `elements.${localName}`].flatMap((owner) => [`${owner}.${name}`, `${owner}.${name}.${value}`])),
    ]);
  }, paths);
  expect([...new Set(used)].filter((name) => tooNew.has(`html.${name}`))).toEqual([]);
});

// The linter knows the objects of the browser, but not what an element or document can do. So this compares the names alone.
test("scripts use no member that is only in newer browsers", () => {
  const known = Object.values(features).flatMap((feature) => (feature.kind === "feature" ? feature.compat_features ?? [] : []));
  const available = new Set(known.filter((name) => !tooNew.has(name)).map((name) => name.split(".").at(-1)));
  const newer = new Set([...tooNew].map((name) => /^api\.(?:Document|Element|HTML\w+|Navigator|Node|Window)\.(\w+)$/u.exec(name)?.[1]).filter((member) => !available.has(member)));
  const files = readdirSync(`${PUBLIC}/js`).filter((name) => name.endsWith("js") && !name.startsWith("fuse")).map((name) => `js/${name}`);
  for (const file of [...files, "sw.js"]) {
    const members = [...readFileSync(`${PUBLIC}/${file}`, "utf8").matchAll(/\.([a-zA-Z]+)/gu)].map(([, member = ""]) => member);
    expect([...new Set(members)].filter((member) => newer.has(member)), file).toEqual([]);
  }
});

test("every exception is still newer than widely available", () => {
  const isOutdated = (id: string): boolean => {
    const feature = features[id];
    if (feature?.kind !== "feature") return true;
    const { baseline, by_compat_key: statusOf } = feature.status;
    return (feature.compat_features ?? []).every((name) => (statusOf?.[name]?.baseline ?? baseline) === "high");
  };
  expect(EXCEPTIONS.filter(isOutdated)).toEqual([]);
});

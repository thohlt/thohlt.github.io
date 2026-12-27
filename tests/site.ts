import { readFileSync } from "node:fs";

export const PUBLIC = process.env.PUBLIC ?? new URL("../public", import.meta.url).pathname;

const sitemap = readFileSync(`${PUBLIC}/sitemap.xml`, "utf8");

export const paths = [...[...sitemap.matchAll(/<loc>([^<]+)<\/loc>/gu)].map(([, url = ""]) => new URL(url).pathname), "/404.html", "/offline/"];

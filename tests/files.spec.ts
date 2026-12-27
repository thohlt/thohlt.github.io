import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { expect, test } from "@playwright/test";
import { PUBLIC, paths } from "./site.ts";

const ROOT = new URL("../", import.meta.url).pathname;

const read = (path: string) => readFileSync(`${PUBLIC}/${path}`, "utf8");
const listFiles = (folder: string) => readdirSync(folder, { recursive: true, withFileTypes: true })
  .filter((entry) => entry.isFile())
  .map(({ parentPath, name }) => `${parentPath}/${name}`);
const textFiles = listFiles(`${ROOT}content`).filter((file) => file.endsWith(".md"));
const valueOf = (source: string, key: string) => source.match(new RegExp(`^${key} = (.*)$`, "m"))?.[1]!.replace(/^["']|["']$/g, "") ?? "";
const posts = textFiles.filter((file) => file.includes("/blog/") && file.endsWith("/index.md")).map((file) => ({ file, source: readFileSync(file, "utf8") }));
const isDraft = (source: string) => valueOf(source, "draft") === "true";
const published = posts.filter(({ source }) => !isDraft(source));
const drafts = posts.filter(({ source }) => isDraft(source));
const pngWidth = (path: string) => readFileSync(`${PUBLIC}/${path}`).readUInt32BE(16);

test.skip(() => test.info().project.name !== "chrome-desktop", "the files are the same in every browser");

test("feed lists every published post with a description", () => {
  const items = read("rss.xml").split("<item>").slice(1);
  expect(items).toHaveLength(published.length);
  for (const item of items) {
    for (const element of ["title", "link", "guid", "pubDate", "description"]) expect(item).toMatch(new RegExp(`<${element}[^>]*>[^<]+`));
  }
});

test("drafts are not published", () => {
  const everything = ["rss.xml", "sitemap.xml", "search_index.en.json"].map(read).join();
  for (const { file } of drafts) {
    const path = `/blog/${file.match(/([^/]+)\/index\.md$/)![1]!.replace(/^[\d-]+_/, "")}/`;
    expect(everything).not.toContain(path);
    expect(existsSync(PUBLIC + path), path).toBe(false);
  }
});

test("every published post has a title, author, date and a description of useful length", () => {
  for (const { file, source } of published) {
    expect(valueOf(source, "title"), file).toBeTruthy();
    expect(source, file).toMatch(/^authors = \["/m);
    expect(valueOf(source, "date"), file).toMatch(/^\d{4}-\d{2}-\d{2}/);
    expect(valueOf(source, "description").length, file).toBeGreaterThanOrEqual(50);
    expect(valueOf(source, "description").length, file).toBeLessThanOrEqual(160);
  }
});

test("manifest and icons exist in the sizes they claim", () => {
  const { name, start_url, icons } = JSON.parse(read("site.webmanifest")) as { name: string; start_url: string; icons: { src: string; sizes: string }[] };
  expect(name).toBe("Thilo Hohlt");
  expect(start_url).toBe("/");
  for (const { src, sizes } of icons) expect(`${pngWidth(src)}x${pngWidth(src)}`).toBe(sizes);
  expect(pngWidth("apple-touch-icon.png")).toBe(180);
  expect(existsSync(`${PUBLIC}/favicon.ico`) && existsSync(`${PUBLIC}/favicon.svg`)).toBe(true);
});

test("custom domain is kept", () => {
  expect(read("CNAME").trim()).toBe("thilohohlt.com");
});

test("photo originals are not published, and the site stays below half of the 1 GB Pages limit", () => {
  const files = listFiles(PUBLIC);
  expect(files.filter((file) => file.endsWith(".JPG"))).toEqual([]);
  expect(files.reduce((sum, file) => sum + statSync(file).size, 0)).toBeLessThan(500 * 1024 ** 2);
});

test("links and images leave out the host, but addresses for search engines keep it", () => {
  for (const path of paths.filter((candidate) => candidate !== "/404.html")) {
    const html = read(`${path}index.html`);
    const host = html.match(/property="og:image" content="(https?:\/\/[^/]+)/)![1];
    const full = html.split("\n").filter((line) => !line.includes('rel="canonical"')).join("\n").match(new RegExp(`(?:href|src|srcset)="[^"]*${host}/[^"]*"`, "g"));
    expect(full, path).toBeNull();
    expect(html, path).toContain(`<link rel="canonical" href="${host}${path}">`);
  }
});

test("images in published posts have a WebP from optimize-images.sh, and the pages use it", () => {
  for (const { file } of published) {
    const folder = file.replace("/index.md", "");
    const images = readdirSync(folder).filter((name) => name.endsWith(".png"));
    const path = `/blog/${folder.match(/([^/]+)$/)![1]!.replace(/^[\d-]+_/, "")}/`;
    for (const webp of images.map((name) => name.replace(".png", ".webp"))) {
      expect(existsSync(`${folder}/${webp}`), `${webp} is missing, run ./optimize-images.sh`).toBe(true);
      expect(existsSync(PUBLIC + path + webp), path + webp).toBe(true);
      expect(read(`${path}index.html`)).toContain(`<img src="${path}${webp}"`);
    }
  }
});

const importsOf = (name: string): string[] => {
  const direct = [...read(`js/${name}`).matchAll(/from\s*"\.\/([^"]+)"/g)].map(([, file]) => file!);
  return direct.flatMap((file) => [file, ...importsOf(file)]);
};

test("head names every script of the page, so nothing else delays them", () => {
  for (const path of paths) {
    const html = read(path.endsWith("/") ? `${path}index.html` : path);
    const [head, body] = html.split("</head>") as [string, string];
    expect(body, path).not.toContain('type="module"');
    const modules = [...head.matchAll(/type="module" src="\/js\/([^"?]+)/g)].map(([, name]) => name!);
    expect(modules.length, path).toBeGreaterThan(0);
    for (const file of modules.flatMap(importsOf)) expect(head, `${file} on ${path}`).toContain(`rel="modulepreload" href="/js/${file}"`);
  }
});

test("pages stay small", () => {
  for (const path of paths) {
    const html = read(path.endsWith("/") ? `${path}index.html` : path);
    expect(Buffer.byteLength(html), path).toBeLessThan(200 * 1024);
  }
  for (const file of listFiles(`${PUBLIC}/js`)) expect(statSync(file).size, file).toBeLessThan(40 * 1024);
});

test("text is American English", () => {
  const british = /\b(\w*(?:colour|favour|behaviour|honour|neighbour)\w*|centre\w*|licence|grey|towards|afterwards|whilst|programme|e-mail\w*|(?:organ|recogn|real|optim|custom|summar|minim|maxim|special)is(?:e|es|ed|ing|ation)|analys(?:e|ed|ing)|cancell(?:ed|ing)|travell(?:ed|ing))\b/i;
  for (const file of textFiles) {
    const source = readFileSync(file, "utf8");
    if (isDraft(source)) continue;
    const prose = source.replace(/```[\s\S]*?```|`[^`]*`|\]\([^)]*\)|https?:\S+/g, "");
    expect(prose.match(british)?.[0], file).toBeUndefined();
  }
});

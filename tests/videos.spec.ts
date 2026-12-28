import { type SpawnSyncReturns, spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, truncateSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Page } from "@playwright/test";
import { listOf, numberIn, textIn, valueIn } from "../public/js/data.mjs";
import { defined, expect, test } from "./helpers.ts";
import { LIKE_A_CAMCORDER, commandsIn, installCommands, recordVideo } from "./shell.ts";

const ROOT = new URL("..", import.meta.url).pathname;
const RELEASE = "https://github.com/thohlt/thohlt.github.io/releases/download/public-videos/";

test.skip(() => test.info().project.name !== "chrome-desktop", "the script is the same for every browser");

let work: string;
let site: string;
let camera: string;

// A copy of this website without its photos.
test.beforeEach(() => {
  work = mkdtempSync(join(tmpdir(), "videos-test-"));
  site = join(work, "site");
  camera = join(work, "camera");
  mkdirSync(camera);
  const isWanted = (path: string): boolean => !/\/static\/(?:photography|processed_images)/u.test(path);
  for (const name of ["content", "sass", "static", "templates", "ts", "build-scripts.mts", "photo-tools.sh", "videos.sh", "zola.toml"]) cpSync(ROOT + name, join(site, name), { recursive: true, filter: isWanted });
  mkdirSync(join(site, "static/photography/optimized"), { recursive: true });
  installCommands(work, ["public-videos"]);
});

test.afterEach(() => { rmSync(work, { recursive: true }); });

const run = (command: string, options: string[], fails = ""): SpawnSyncReturns<string> => spawnSync(command, options, { cwd: camera, env: commandsIn(work, fails), encoding: "utf8" });
const videos = (options: string[], fails = ""): SpawnSyncReturns<string> => run(join(site, "videos.sh"), options, fails);
const released = (): string[] => readdirSync(join(work, "releases/public-videos")).toSorted();
const inRelease = (name: string): string => join(work, "releases/public-videos", name);
const pathOf = (name: string): string => join(site, "static/photography/optimized", name);
const uploadsIn = (): string[] => readFileSync(join(work, "calls"), "utf8").split("\n").filter((call) => call.startsWith("release upload"));

const piecesOf = (name: string): { file: string; duration: number }[] => {
  const list: unknown = JSON.parse(readFileSync(pathOf(`${name}.json`), "utf8"));
  return listOf(valueIn(list, "pieces"), (piece) => ({ file: textIn(piece, "file"), duration: numberIn(piece, "duration") }));
};

const lengthOf = (path: string): number => Number(run("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", path]).stdout);

const endOf = (path: string, stream: "a" | "v"): number => {
  const { stdout } = run("ffprobe", ["-v", "error", "-select_streams", stream, "-show_entries", "packet=pts_time", "-of", "json", path]);
  return Math.max(...listOf(valueIn(JSON.parse(stdout), "packets"), (packet) => Number(textIn(packet, "pts_time"))));
};

const addVideo = (): string => {
  recordVideo(join(camera, "00012.MTS"), ...LIKE_A_CAMCORDER);
  const { status, stdout, stderr } = videos(["add", "00012.MTS"]);
  expect(status, stderr).toBe(0);
  return stdout;
};

test("video from a camera is uploaded in pieces, whole and unchanged", () => {
  addVideo();
  const pieces = piecesOf("00012");
  expect(pieces.map(({ duration }) => Math.round(duration))).toEqual([8, 2]);
  expect(released()).toEqual(["00012-web.mp4", "00012.MTS", ...pieces.map(({ file }) => file)].toSorted());
  for (const { file } of pieces) expect(readFileSync(inRelease(file), "utf8")).toMatch(/^original\("[\w+/=]+"\)$/u);
  expect(readFileSync(inRelease("00012.MTS")).equals(readFileSync(join(camera, "00012.MTS")))).toBe(true);
  expect(Math.round(lengthOf(inRelease("00012-web.mp4")))).toBe(10);
  // The index at the start lets browsers play it before all of it is there.
  expect(readFileSync(inRelease("00012-web.mp4"), "latin1").slice(0, 200)).toContain("moov");
  expect(readFileSync(pathOf("00012.WEBP"), "latin1").slice(8, 12)).toBe("WEBP");
});

const buildWith = (entry: string): void => {
  const path = join(site, "content/photos/index.md");
  const [start] = readFileSync(path, "utf8").split("[[extra.photos]]");
  writeFileSync(path, `${defined(start)}${entry}+++\n`);
  for (const [command, options] of [["node", ["build-scripts.mts"]], ["zola", ["build", "--base-url", "http://localhost:8080"]]] as const) {
    const { status, stderr } = spawnSync(command, options, { cwd: site, encoding: "utf8" });
    expect(status, stderr).toBe(0);
  }
};

const openSite = async (page: Page, path: string): Promise<void> => {
  await page.route("http://localhost:8080/**", (route) => {
    const file = join(site, "public", new URL(route.request().url()).pathname);
    return route.fulfill({ path: file.endsWith("/") ? `${file}index.html` : file });
  });
  await page.route(`${RELEASE}*`, (route) => route.fulfill({ contentType: "application/octet-stream", path: inRelease(route.request().url().slice(RELEASE.length)) }));
  await page.goto(path);
};

test("video with the entry that the script prints plays on the photos page, to its end", async ({ page }) => {
  const output = addVideo();
  buildWith(output.slice(output.indexOf("[[extra.photos]]")));
  await openSite(page, "/");
  await expect(page.locator(".recent-photos a")).toHaveAttribute("href", "/photos/#video-00012");
  await page.goto("/photos/#video-00012");
  await expect(page.locator(".lightbox-caption")).toHaveText(`Place, Country, ${new Date().getFullYear()} (video)`);
  await expect(page.locator(".lightbox-original a")).toHaveAttribute("href", `${RELEASE}00012.MTS`);
  await page.locator(".lightbox-play").click();
  const player = page.locator("#lightbox video");
  await expect.poll(() => player.evaluate((video: HTMLVideoElement) => video.ended), { timeout: 20_000 }).toBe(true);
  await expect(page.locator(".gallery a")).toHaveAttribute("href", `${RELEASE}00012-web.mp4`);
  await expect(page.locator(".gallery-note")).toContainText("each video is downloaded");
});

test("picture does not freeze at the end, also when the sound is longer or shorter", () => {
  for (const [name, sound] of [["same", 10], ["longer", 12], ["shorter", 8]] as const) {
    recordVideo(join(camera, `${name}.MTS`), ...LIKE_A_CAMCORDER, "-t", "12", "-filter:a", `atrim=end=${sound}`, "-filter:v", "tinterlace=interleave_top,setsar=4/3,trim=end=10");
    expect(videos(["add", `${name}.MTS`]).status).toBe(0);
    const whole = inRelease(`${name}-web.mp4`);
    expect(endOf(whole, "v")).toBeCloseTo(10, 0);
    expect(Math.abs(endOf(whole, "a") - endOf(whole, "v"))).toBeLessThan(0.1);
  }
});

test("after a failed upload, adding the video again uploads only what is missing", () => {
  addVideo();
  const [first] = piecesOf("00012");
  rmSync(inRelease(defined(first).file));
  writeFileSync(join(work, "interrupted"), "00012-web.mp4");
  rmSync(pathOf("00012.WEBP"));
  expect(videos(["add", "00012.MTS"], "release upload").status).toBe(1);
  expect(existsSync(pathOf("00012.WEBP"))).toBe(false);
  expect(videos(["add", "00012.MTS"]).status).toBe(0);
  expect(defined(uploadsIn().at(-1)).match(/\S+(?=\s)/gu)?.slice(3).map((path) => path.replace(/.*\//u, "")).toSorted()).toEqual([defined(first).file, "00012-web.mp4"].toSorted());
});

test("removed video is deleted from GitHub, and no other one", () => {
  addVideo();
  recordVideo(join(camera, "00013.mp4"), "-t", "1");
  const before = released();
  expect(videos(["add", "00013.mp4"]).status).toBe(0);
  expect(videos(["remove", "00013"]).status).toBe(0);
  expect(released()).toEqual(before);
  expect(readdirSync(join(site, "static/photography/optimized")).toSorted()).toEqual(["00012.WEBP", "00012.json"]);
});

test("what a failed upload left can be removed", () => {
  addVideo();
  rmSync(pathOf("00012.WEBP"));
  expect(videos(["remove", "00012"]).status).toBe(0);
  expect(released()).toEqual([]);
});

test("removed video leaves the pieces that the same recording under another name needs", () => {
  addVideo();
  recordVideo(join(camera, "copy.MTS"), ...LIKE_A_CAMCORDER);
  expect(videos(["add", "copy.MTS"]).status).toBe(0);
  const pieces = piecesOf("copy").map(({ file }) => file);
  expect(piecesOf("00012").map(({ file }) => file)).toEqual(pieces);
  expect(videos(["remove", "00012"]).status).toBe(0);
  expect(released()).toEqual(["copy-web.mp4", "copy.MTS", ...pieces].toSorted());
});

test("mistakes are explained and upload nothing", () => {
  writeFileSync(join(camera, "text.MTS"), "text");
  recordVideo(join(camera, "my video.mp4"), "-t", "1");
  recordVideo(join(camera, "large.mp4"), "-t", "1");
  recordVideo(join(camera, "DSC00001.mp4"), "-t", "1");
  recordVideo(join(camera, "00012-web.mp4"), "-t", "1");
  recordVideo(join(camera, "home.mov"), "-t", "1", "-metadata", "location=+54.4000+013.6000/", "-movflags", "use_metadata_tags");
  truncateSync(join(camera, "large.mp4"), 2 * 1024 ** 3);
  writeFileSync(pathOf("DSC00001.WEBP"), "");
  const mistakes = [
    [[], "Usage"],
    [["publish", "large.mp4"], "Usage"],
    [["add", "missing.MTS"], "There is no file"],
    [["add", "text.MTS"], "cannot be read"],
    [["add", "my video.mp4"], "may only have letters"],
    [["add", "large.mp4"], "too large"],
    [["add", "00012-web.mp4"], "may not end in"],
    [["add", "home.mov"], "says where it was recorded"],
    [["add", "DSC00001.mp4"], "already a photo or video"],
    [["remove", "DSC00001"], "There is no video"],
  ] as const;
  for (const [options, message] of mistakes) {
    const { status, stderr } = videos([...options]);
    expect(stderr).toContain(message);
    expect(status).toBe(1);
  }
  expect(released()).toEqual([]);
  expect(statSync(pathOf("DSC00001.WEBP")).size).toBe(0);
});

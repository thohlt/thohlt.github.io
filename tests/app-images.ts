// Makes the pictures that the manifest names. Run it with public/ on port 8080: node tests/app-images.ts
import { mkdir } from "node:fs/promises";
import { type Browser, chromium } from "@playwright/test";
import { asApp } from "./helpers.ts";

const SITE = "http://localhost:8080";
const FOLDER = new URL("../static/app/", import.meta.url).pathname;
const SCREENS = [
  { name: "home", path: "/", width: 390, height: 844 },
  { name: "photography", path: "/photography/", width: 390, height: 844 },
  { name: "blog", path: "/blog/", width: 390, height: 844 },
  { name: "computer", path: "/", width: 1280, height: 800 },
];
const SHORTCUTS = { blog: "/blog/", photography: "/photography/", search: "/search/" };

const takeScreenshots = async (browser: Browser): Promise<void> => {
  for (const { name, path, width, height } of SCREENS) {
    const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: width < 500 ? 2 : 1, reducedMotion: "reduce" });
    await page.addInitScript(asApp);
    await page.goto(SITE + path);
    await page.screenshot({ path: `${FOLDER}screen-${name}.jpg`, quality: 85 });
    await page.close();
  }
};

// The icon of the menu, on the background of the app icon.
const drawShortcuts = async (browser: Browser): Promise<void> => {
  const page = await browser.newPage({ viewport: { width: 192, height: 192 } });
  for (const [name, path] of Object.entries(SHORTCUTS)) {
    await page.goto(SITE);
    await page.locator(`.menu a[href="${path}"] .icon`).first().evaluate((icon) => {
      icon.setAttribute("style", "inline-size: 100px; block-size: 100px; color: #f4f4f2");
      document.body.replaceChildren(icon);
      document.body.setAttribute("style", "display: grid; place-items: center; block-size: 192px; min-block-size: 0; background: #3a3a3a");
    });
    await page.screenshot({ path: `${FOLDER}shortcut-${name}.png` });
  }
  await page.close();
};

await mkdir(FOLDER, { recursive: true });
const browser = await chromium.launch();
await takeScreenshots(browser);
await drawShortcuts(browser);
await browser.close();

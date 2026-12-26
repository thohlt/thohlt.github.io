import { devices } from "@playwright/test";
import { PUBLIC } from "./site.mjs";

const desktop = devices["Desktop Chrome"];

export default {
  testDir: ".",
  testMatch: "compare.spec.mjs",
  outputDir: "comparison/results",
  snapshotPathTemplate: "comparison/before/{projectName}/{arg}{ext}",
  updateSnapshots: "none",
  fullyParallel: true,
  timeout: 90_000,
  reporter: [
    ["dot"],
    ["json", { outputFile: "comparison/results.json" }],
    ["html", { open: "never", outputFolder: "comparison/report" }],
  ],
  expect: { toHaveScreenshot: { timeout: 60_000, threshold: 0, maxDiffPixels: 0 } },
  // Screenshots of a page that still draws its header would differ each time.
  use: { baseURL: "http://localhost:8080", contextOptions: { reducedMotion: "reduce" } },
  webServer: {
    command: `python3 -m http.server 8080 --directory "${PUBLIC}"`,
    url: "http://localhost:8080",
    stderr: "ignore",
  },
  projects: [
    { name: "phone", use: { ...desktop, viewport: { width: 390, height: 844 }, hasTouch: true } },
    { name: "tablet", use: { ...desktop, viewport: { width: 820, height: 1180 }, hasTouch: true } },
    { name: "desktop", use: { ...desktop, viewport: { width: 1440, height: 900 } } },
  ],
};

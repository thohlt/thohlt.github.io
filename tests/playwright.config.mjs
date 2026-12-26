import { cpus } from "node:os";
import { devices } from "@playwright/test";

const { ENGINES = "chromium,firefox,webkit", SITE_URL, CI } = process.env;

// Without a graphics card, WebKit otherwise emulates one, which takes a third longer.
process.env.WEBKIT_SKIA_ENABLE_CPU_RENDERING = "1";

const projects = [
  { name: "chrome-desktop", use: { ...devices["Desktop Chrome"], viewport: { width: 1440, height: 900 } } },
  { name: "chrome-android", use: devices["Pixel 7"] ?? devices["Pixel 5"] },
  { name: "firefox-desktop", use: { ...devices["Desktop Firefox"], viewport: { width: 1440, height: 900 } } },
  { name: "safari-desktop", use: { ...devices["Desktop Safari"], viewport: { width: 1440, height: 900 } } },
  { name: "safari-iphone", use: devices["iPhone 15"] ?? devices["iPhone 13"] },
  { name: "safari-ipad", use: devices["iPad (gen 11)"] ?? devices["iPad (gen 7)"] },
];

export default {
  testDir: ".",
  testIgnore: "compare.spec.mjs",
  outputDir: "results",
  fullyParallel: true,
  forbidOnly: Boolean(CI),
  // The tests wait a lot, so more of them than processors keep the machine busy.
  workers: CI ? cpus().length * 1.5 : undefined,
  retries: CI ? 1 : 0,
  maxFailures: CI ? 10 : 0,
  reporter: CI ? [["github"], ["list"], ["html", { open: "never", outputFolder: "report" }]] : "list",
  use: {
    baseURL: SITE_URL ?? "http://localhost:8080",
    trace: CI ? "on-first-retry" : "off",
    screenshot: "only-on-failure",
  },
  webServer: SITE_URL ? undefined : {
    command: "python3 -m http.server 8080 --directory ../public",
    url: "http://localhost:8080",
    reuseExistingServer: !CI,
    stderr: "ignore",
  },
  projects: projects.filter(({ use }) => ENGINES.split(",").includes(use.defaultBrowserType)),
};

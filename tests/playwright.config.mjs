import { cpus } from "node:os";
import { devices } from "@playwright/test";

const { ENGINES = "chromium,firefox,webkit", SITE_URL, CI } = process.env;

// Without a graphics card, WebKit otherwise emulates one, which takes a third longer.
process.env.WEBKIT_SKIA_ENABLE_CPU_RENDERING = "1";

// Every device runs every test, except those with a tag: @phone sets the window size of a phone, and @desktop sets that of
// a desktop or does not depend on the device. One device of each engine is enough for them. Firefox has only one.
// The desktops have ordinary screens, the phones and the tablet high-resolution ones, which take Safari twice as long.
const projects = [
  { name: "chrome-desktop", grepInvert: /@phone/, use: { ...devices["Desktop Chrome"], viewport: { width: 1440, height: 900 } } },
  { name: "chrome-android", grepInvert: /@desktop/, use: devices["Pixel 7"] ?? devices["Pixel 5"] },
  { name: "firefox-desktop", use: { ...devices["Desktop Firefox"], viewport: { width: 1440, height: 900 } } },
  { name: "safari-desktop", grepInvert: /@phone/, use: { ...devices["Desktop Safari"], viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 } },
  { name: "safari-iphone", grepInvert: /@desktop/, use: devices["iPhone 15"] ?? devices["iPhone 13"] },
  { name: "safari-ipad", grepInvert: /@phone|@desktop/, use: devices["iPad (gen 11)"] ?? devices["iPad (gen 7)"] },
];

export default {
  testDir: ".",
  testIgnore: "compare.spec.mjs",
  outputDir: "results",
  fullyParallel: true,
  forbidOnly: Boolean(CI),
  workers: CI ? cpus().length : undefined,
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

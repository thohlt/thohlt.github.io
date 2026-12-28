import { cpus } from "node:os";
import { devices } from "@playwright/test";

const { ENGINES = "chromium,firefox,webkit", SITE_URL, CI } = process.env;

// Without a graphics card, WebKit otherwise emulates one, which takes a third longer.
process.env.WEBKIT_SKIA_ENABLE_CPU_RENDERING = "1";

const isCI = Boolean(CI);

// The older versions of Playwright lack the newer devices.
const newestOf = (newest: string, older: string): (typeof devices)[string] => {
  const device = devices[newest] ?? devices[older];
  if (!device) throw new Error(`Playwright has neither ${newest} nor ${older}`);
  return device;
};

// Every device runs every test, except those with a tag: @phone sets the window size of a phone, and @desktop sets that of
// a desktop or does not depend on the device. One device of each engine is enough for them. Firefox has only one.
// The desktops have ordinary screens, the phones and the tablet high-resolution ones, which take Safari twice as long.
const projects = [
  { name: "chrome-desktop", grepInvert: /@phone/u, use: { ...devices["Desktop Chrome"], viewport: { width: 1440, height: 900 } } },
  { name: "chrome-android", grepInvert: /@desktop/u, use: newestOf("Pixel 7", "Pixel 5") },
  { name: "firefox-desktop", use: { ...devices["Desktop Firefox"], viewport: { width: 1440, height: 900 } } },
  { name: "safari-desktop", grepInvert: /@phone/u, use: { ...devices["Desktop Safari"], viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 } },
  { name: "safari-iphone", grepInvert: /@desktop/u, use: newestOf("iPhone 15", "iPhone 13") },
  { name: "safari-ipad", grepInvert: /@phone|@desktop/u, use: newestOf("iPad (gen 11)", "iPad (gen 7)") },
];

export default {
  testDir: ".",
  testIgnore: "compare.spec.ts",
  outputDir: "results",
  fullyParallel: true,
  forbidOnly: isCI,
  workers: isCI ? cpus().length : undefined,
  retries: isCI ? 1 : 0,
  maxFailures: isCI ? 10 : 0,
  reporter: isCI ? [["github"], ["list"], ["html", { open: "never", outputFolder: "report" }]] : "list",
  use: {
    baseURL: SITE_URL ?? "http://localhost:8080",
    trace: isCI ? "on-first-retry" : "off",
    screenshot: "only-on-failure",
  },
  webServer: SITE_URL === undefined ? {
    command: "python3 -m http.server 8080 --directory ../public",
    url: "http://localhost:8080",
    reuseExistingServer: !isCI,
    stderr: "ignore",
  } : undefined,
  projects: projects.filter(({ use }) => ENGINES.split(",").includes(use.defaultBrowserType)),
};

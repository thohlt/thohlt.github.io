import { defineConfig, devices } from "@playwright/test";

const { ENGINES = "chromium,firefox,webkit", CI } = process.env;

const projects = [
  { name: "chrome-desktop", use: { ...devices["Desktop Chrome"], viewport: { width: 1440, height: 900 } } },
  { name: "chrome-android", use: devices["Pixel 7"] },
  { name: "firefox-desktop", use: { ...devices["Desktop Firefox"], viewport: { width: 1440, height: 900 } } },
  { name: "safari-desktop", use: { ...devices["Desktop Safari"], viewport: { width: 1440, height: 900 } } },
  { name: "safari-iphone", use: devices["iPhone 15"] },
  { name: "safari-ipad", use: devices["iPad (gen 11)"] },
];

export default defineConfig({
  testDir: ".",
  outputDir: "results",
  fullyParallel: true,
  forbidOnly: Boolean(CI),
  workers: CI ? "100%" : undefined,
  retries: CI ? 1 : 0,
  reporter: CI ? [["github"], ["list"], ["html", { open: "never", outputFolder: "report" }]] : "list",
  use: {
    baseURL: "http://localhost:8080",
    trace: CI ? "on-first-retry" : "off",
    screenshot: "only-on-failure",
  },
  webServer: {
    command: "python3 -m http.server 8080 --directory ../public",
    url: "http://localhost:8080",
    reuseExistingServer: !CI,
    stderr: "ignore",
  },
  projects: projects.filter(({ use }) => ENGINES.split(",").includes(use.defaultBrowserType)),
});

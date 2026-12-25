import { defineConfig, devices } from "@playwright/test";

const channel = process.env.PLAYWRIGHT_CHANNEL || "msedge";

export default defineConfig({
  testDir: "./tests/e2e",
  fullyParallel: true,
  retries: 1,
  reporter: [["list"], ["html", { open: "never" }]],
  use: {
    baseURL: "http://127.0.0.1:4173",
    channel,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
    video: "off",
  },
  webServer: {
    command: "npm run build:static && npx vite preview --config vite.static.config.ts --host 127.0.0.1 --port 4173",
    url: "http://127.0.0.1:4173",
    reuseExistingServer: true,
    timeout: 120_000,
  },
  projects: [
    { name: "desktop-edge", use: { viewport: { width: 1440, height: 900 } } },
    { name: "android-layout", use: { ...devices["Pixel 7"], defaultBrowserType: "chromium", channel } },
    { name: "iphone-layout", use: { ...devices["iPhone 13"], defaultBrowserType: "chromium", channel } },
  ],
});

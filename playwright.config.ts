import { defineConfig } from "@playwright/test";
const baseURL = "http://127.0.0.1:4197";
export default defineConfig({
  testDir: "tests",
  testMatch: "**/*.spec.ts",
  workers: 2,
  projects: [
    { name: "chromium", use: { browserName: "chromium" } },
    ...(process.env.PC_WEBKIT
      ? [{ name: "webkit", use: { browserName: "webkit" as const } }]
      : []),
  ],
  use: {
    baseURL,
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
  },
  webServer: [
    {
      command: "npm run preview -- --host 127.0.0.1 --port 4197 --strictPort",
      url: baseURL,
    },
    {
      command: "npm run dev -- --host 127.0.0.1 --port 4198 --strictPort",
      url: "http://127.0.0.1:4198",
    },
  ],
});

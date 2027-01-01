import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './e2e',
  timeout: process.env.CI ? 45000 : 20000,
  use: {
    screenshot: 'only-on-failure',
    actionTimeout: process.env.CI ? 15000 : 0,
    baseURL: 'http://127.0.0.1:9417',
    viewport: { width: 1440, height: 950 },
    channel: process.env.CI ? 'chromium' : 'chrome',
  },
  webServer: {
    command: 'vite preview --outDir dist/spa --host 127.0.0.1 --port 9417 --strictPort',
    url: 'http://127.0.0.1:9417',
  },
});

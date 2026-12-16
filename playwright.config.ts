import { existsSync } from 'node:fs';
import { defineConfig, devices } from '@playwright/test';

// The cloud sessions ship a pre-installed Chromium; use it when present.
const executablePath = existsSync('/opt/pw-browsers/chromium') ? '/opt/pw-browsers/chromium' : undefined;
const launchOptions = executablePath ? { executablePath } : {};

export default defineConfig({
  testDir: 'e2e',
  timeout: 150_000,
  use: { baseURL: 'http://localhost:4173', launchOptions, serviceWorkers: 'block' },
  webServer: { command: 'npm run build && npx vite preview --port 4173 --strictPort', url: 'http://localhost:4173', reuseExistingServer: true, timeout: 120_000 },
  projects: [
    { name: 'phone-375', testIgnore: /extension\.spec/, use: { viewport: { width: 375, height: 740 }, isMobile: true, hasTouch: true, launchOptions } },
    { name: 'pixel7', testIgnore: /extension\.spec/, use: { ...devices['Pixel 7'], launchOptions } },
    { name: 'desktop', use: { viewport: { width: 1280, height: 800 }, launchOptions } },
  ],
});

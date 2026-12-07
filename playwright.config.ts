import { defineConfig, devices } from '@playwright/test';

/**
 * End-to-end tests against the production build (vite preview), in a real Chromium.
 * Service workers are blocked so every test sees the current build; motion is reduced so
 * accessibility checks never measure colors halfway through an animation.
 */
export default defineConfig({
  testDir: 'e2e',
  timeout: 30_000,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['list'], ['github']] : 'list',
  use: {
    baseURL: 'http://localhost:4173/finora/',
    serviceWorkers: 'block',
    reducedMotion: 'reduce',
    locale: 'he-IL',
    trace: 'retain-on-failure',
  },
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'] } },
    { name: 'mobile', use: { ...devices['Pixel 7'] } },
  ],
  webServer: {
    command: 'npm run preview -w @finora/web -- --port 4173 --strictPort',
    url: 'http://localhost:4173/finora/',
    reuseExistingServer: !process.env.CI,
  },
});

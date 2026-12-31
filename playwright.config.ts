import { defineConfig, devices } from '@playwright/test'
export default defineConfig({
  testDir: './tests',
  testMatch: '**/*.spec.ts',
  use: { baseURL: 'http://127.0.0.1:4173', timezoneId: 'Australia/Sydney' },
  webServer: { command: 'npm run preview -- --host 127.0.0.1 --strictPort', url: 'http://127.0.0.1:4173' },
  projects: [
    { name: 'Pixel 8 viewport', use: { ...devices['Pixel 7'], viewport: { width: 393, height: 873 } } },
    { name: 'Tablet Chromium', use: { ...devices['Desktop Chrome'], viewport: { width: 820, height: 1180 }, hasTouch: true } },
    { name: 'Desktop Chromium', use: { ...devices['Desktop Chrome'] } }
  ]
})

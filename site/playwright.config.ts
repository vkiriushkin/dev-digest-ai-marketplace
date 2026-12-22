import { test as base, defineConfig, devices } from '@playwright/test';

const PORT = process.env.PORT ?? '4173';
const URL = `http://localhost:${PORT}/dev-digest-ai-marketplace/`;

/** Use this `test` in each spec file: it fails on a script error and on a request that the page must not make. */
export const test = base.extend<{ pageErrors: void }>({
  pageErrors: [
    async ({ context }, use) => {
      const errors: string[] = [];
      context.on('weberror', (error) => errors.push(String(error.error())));
      context.on('console', (message) => {
        if (message.text().includes('Content Security Policy')) errors.push(message.text());
      });
      await use();
      base.expect(errors, 'errors in the page').toEqual([]);
    },
    { auto: true },
  ],
});
export const expect = base.expect;

export default defineConfig({
  testDir: 'e2e',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  reporter: process.env.CI ? [['github'], ['list']] : 'list',
  // Addresses in the tests have no slash at the start: `page.goto('plugins/simple-skill/')`.
  use: { baseURL: URL, trace: 'retain-on-failure' },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: {
    command: 'npm run preview:sample',
    // This page is always there. The start page comes with a later package.
    url: `${URL}404.html`,
    // An old server could show an old build.
    reuseExistingServer: false,
    env: { PORT },
  },
});

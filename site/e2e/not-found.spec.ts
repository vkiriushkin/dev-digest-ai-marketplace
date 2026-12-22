import { expect, test } from '../playwright.config.ts';

const BACKGROUND = { light: 'rgb(255, 255, 255)', dark: 'rgb(10, 10, 10)' };

for (const colorScheme of ['light', 'dark'] as const) {
  test(`AC-18: an unknown address shows the text and a link to the catalog (${colorScheme})`, async ({ page }) => {
    await page.emulateMedia({ colorScheme });
    const response = await page.goto('plugins/unknown/skills/unknown/');
    expect(response?.status()).toBe(404);
    await expect(page).toHaveTitle('Not found · dev-digest-ai-marketplace');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('This artifact does not exist or was removed.');
    await expect(page.getByRole('link', { name: 'Open the full catalog' })).toHaveAttribute(
      'href',
      '/dev-digest-ai-marketplace/',
    );
    await expect(page.locator('body')).toHaveCSS('background-color', BACKGROUND[colorScheme]);
  });
}

test('AC-18: the page loads all its files from the site, fonts too', async ({ page, baseURL }) => {
  const failed: string[] = [];
  const foreign: string[] = [];
  const address = new URL('unknown', baseURL).href;
  page.on('request', (request) => {
    if (new URL(request.url()).origin !== new URL(address).origin) foreign.push(request.url());
  });
  page.on('response', (response) => {
    if (response.status() !== 200 && response.url() !== address) failed.push(response.url());
  });
  await page.goto('unknown');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  const fonts = await page.evaluate(async () => {
    await document.fonts.ready;
    return [...document.fonts].filter((font) => font.status === 'loaded').map((font) => font.family);
  });
  // The order and the quotes depend on the browser.
  expect(fonts.join()).toContain('Inter Variable');
  expect(fonts.join()).toContain('JetBrains Mono Variable');
  expect(failed).toEqual([]);
  expect(foreign).toEqual([]);
});

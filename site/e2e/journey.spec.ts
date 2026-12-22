import type { Page } from '@playwright/test';
import { expect, test } from '../playwright.config.ts';

const field = (page: Page) => page.getByRole('searchbox', { name: 'What do you need?' });
const cards = (page: Page) => page.getByRole('article');
const heading = (page: Page) => page.getByRole('heading', { level: 1 });
const fullText = (page: Page) => page.locator('section', { has: page.getByRole('heading', { name: 'Full text' }) });

test('AC-12: search, open a card, and open its address in a new tab: both show the same full text', async ({
  page,
  context,
}) => {
  await page.goto('./');
  await field(page).fill('I need a skill for database design');
  const card = cards(page).filter({ hasText: 'in complete-tools' }).filter({ hasText: 'table-design' });
  await card.getByRole('link').click();
  await expect(page).toHaveURL(/\/plugins\/complete-tools\/skills\/table-design\/$/);
  await expect(heading(page)).toHaveText('table-design');
  await expect(fullText(page)).toContainText('Check the cardinality of the column first.');

  const copy = await context.newPage();
  const response = await copy.goto(page.url());
  expect(response?.status()).toBe(200);
  await expect(heading(copy)).toHaveText('table-design');
  expect(await fullText(copy).innerText()).toBe(await fullText(page).innerText());

  // The way back leads to the same results.
  await page.goBack();
  await expect(field(page)).toHaveValue('I need a skill for database design');
  await expect(card).toBeVisible();
});

test('AC-12: each card of the catalog opens the page of its artifact', async ({ page, context }) => {
  await page.goto('./');
  await expect(cards(page)).toHaveCount(13);
  const artifacts = await cards(page).evaluateAll((items) =>
    items.map((item) => ({
      address: item.querySelector('a')!.href,
      name: item.querySelector('a')!.textContent!,
      type: item.querySelector('.type-label')!.textContent!,
    })),
  );
  expect(new Set(artifacts.map(({ address }) => address)).size).toBe(13);
  await Promise.all(
    artifacts.map(async ({ address, name, type }) => {
      const tab = await context.newPage();
      const response = await tab.goto(address);
      expect(response?.status(), address).toBe(200);
      await expect(heading(tab), address).toHaveText(name);
      await expect(tab.locator('.intro .type-label'), address).toHaveText(type);
      await expect(fullText(tab), address).toBeVisible();
    }),
  );
});

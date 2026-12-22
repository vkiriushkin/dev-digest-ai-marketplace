import { AxeBuilder } from '@axe-core/playwright';
import type { Locator, Page } from '@playwright/test';
import { expect, test } from '../playwright.config.ts';

const RULES = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'];

const field = (page: Page) => page.getByRole('searchbox', { name: 'What do you need?' });
const results = (page: Page) => page.getByRole('status');

/** Name, address, and a text that is there when the page is ready */
const PAGES = [
  ['the catalog', './', '13 results'],
  // Found words in names, descriptions, keywords and full texts
  ['search results', './?q=use+warehouse+table', 'In the text:'],
  ['"Nothing found."', './?q=kubernetes', 'Nothing found.'],
  ['a plugin page', 'plugins/complete-tools/', 'Full text'],
  ['a skill page', 'plugins/complete-tools/skills/table-design/', 'Full text'],
  ['an MCP page', 'plugins/complete-tools/mcp/table-info/', 'Full text'],
  ['a page with raw HTML and a wide table', 'plugins/untrusted-text/', 'Wide table'],
  ['the 404 page', 'unknown', 'This artifact does not exist or was removed.'],
] as const;

async function open(page: Page, address: string, text: string) {
  await page.goto(address);
  // A piece of a full text appears only when its card is on the screen.
  if (text === 'In the text:') await page.getByRole('article').last().scrollIntoViewIfNeeded();
  await expect(page.getByText(text).first()).toBeVisible();
}

async function expectNoAxeErrors(page: Page) {
  const { violations, passes } = await new AxeBuilder({ page }).withTags(RULES).analyze();
  // Short, so that the message of a failed test is easy to read.
  const found = violations.flatMap(({ id, nodes }) =>
    nodes.map((node) => `${id}: ${node.target.join(' ')}: ${node.failureSummary}`),
  );
  expect(found).toEqual([]);
  expect(passes.map(({ id }) => id)).toContain('color-contrast');
}

/** The element with the keyboard focus is on the screen, and its line has enough contrast (WCAG 1.4.11: 3 to 1). */
async function expectVisibleFocus(page: Page) {
  const focused = page.locator(':focus');
  await expect(focused).toBeInViewport();
  const { name, style, width, contrast } = await focused.evaluate((element) => {
    const light = (color: string) => {
      const [red, green, blue] = color.match(/[\d.]+/g)!.map((value) => {
        const part = Number(value) / 255;
        return part <= 0.04045 ? part / 12.92 : ((part + 0.055) / 1.055) ** 2.4;
      });
      return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
    };
    const { outlineStyle, outlineWidth, outlineColor } = getComputedStyle(element);
    const both = [light(outlineColor), light(getComputedStyle(document.body).backgroundColor)].sort((a, b) => b - a);
    return {
      name: element.outerHTML.slice(0, 120),
      style: outlineStyle,
      width: parseFloat(outlineWidth),
      contrast: (both[0] + 0.05) / (both[1] + 0.05),
    };
  });
  expect(style, name).not.toBe('none');
  expect(width, name).toBeGreaterThanOrEqual(2);
  expect(contrast, name).toBeGreaterThanOrEqual(3);
}

/** Goes to an element with the Tab key only. */
async function tabTo(page: Page, target: Locator) {
  for (let i = 0; i < 40; i++) {
    await page.keyboard.press('Tab');
    await expectVisibleFocus(page);
    if (await target.evaluate((element) => element === document.activeElement)) return;
  }
  throw new Error(`The Tab key does not reach ${target}`);
}

for (const colorScheme of ['light', 'dark'] as const) {
  test.describe(`${colorScheme} theme`, () => {
    test.use({ colorScheme });

    for (const [name, address, text] of PAGES) {
      test(`Accessibility: ${name} has no axe errors`, async ({ page }) => {
        await open(page, address, text);
        await expectNoAxeErrors(page);
      });
    }

    test('Accessibility: the open filters on a small screen have no axe errors', async ({ page }) => {
      await page.setViewportSize({ width: 360, height: 740 });
      await open(page, './', '13 results');
      await page.getByRole('button', { name: 'Show filters' }).click();
      await page.getByRole('checkbox', { name: /^Skills/ }).check();
      await expectNoAxeErrors(page);
    });

    test('Accessibility: the message about a failed load has no axe errors', async ({ page }) => {
      await page.route('**/data/**', (route) => route.abort());
      await open(page, './', 'The catalog could not be loaded.');
      await expectNoAxeErrors(page);
    });

    for (const width of [1280, 360]) {
      test(`Accessibility: the Tab key reaches everything in order, with a visible focus (${width} px)`, async ({
        page,
      }) => {
        await page.setViewportSize({ width, height: 740 });
        for (const [, address, text] of [PAGES[1], PAGES[3], PAGES[6]]) {
          await open(page, address, text);
          const showFilters = page.getByRole('button', { name: 'Show filters' });
          if (await showFilters.isVisible()) {
            await showFilters.click();
            await page.getByRole('link').first().focus();
            await page.keyboard.press('Shift+Tab');
          }
          const all = await page.evaluate(() => {
            const elements = document.querySelectorAll<HTMLElement>('a[href], button, input, [tabindex]');
            const visible = [...elements].filter((element) => element.checkVisibility());
            visible.forEach((element, i) => (element.dataset.order = String(i)));
            return visible.map((_, i) => String(i));
          });
          const reached: (string | null)[] = [];
          for (let i = 0; i < all.length; i++) {
            await page.keyboard.press('Tab');
            await expectVisibleFocus(page);
            reached.push(await page.locator(':focus').getAttribute('data-order'));
          }
          expect(reached, address).toEqual(all);
        }
      });
    }
  });
}

test('Accessibility: search, a filter, a card and Copy work with the keyboard only', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await open(page, './', '13 results');

  await tabTo(page, field(page));
  await page.keyboard.type('table');
  await expect(results(page)).not.toHaveText('13 results');

  await tabTo(page, page.getByRole('checkbox', { name: /^Skills/ }));
  await page.keyboard.press('Space');
  await expect(page.getByRole('checkbox', { name: /^Skills/ })).toBeChecked();
  await expect(results(page)).toHaveText('3 results');

  await tabTo(page, page.getByRole('article').first().getByRole('link'));
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('table-design');

  const command = await page.locator('.install code').nth(1).innerText();
  const button = page.locator('.install button').nth(1);
  await tabTo(page, button);
  await page.keyboard.press('Enter');
  await expect(button).toHaveText('Copied');
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(command);
  await expect(button).toBeFocused();
});

test('Accessibility: the number of results changes inside the same role="status"', async ({ page }) => {
  await open(page, './', '13 results');
  // A screen reader announces a change inside an element that is already there, not a new element.
  const status = await results(page).elementHandle();
  const text = () => status!.evaluate((element) => (element.isConnected ? element.textContent : 'removed'));
  await field(page).fill('cardinality');
  await expect.poll(text).toBe('1 result');
  await field(page).fill('kubernetes');
  await expect.poll(text).toBe('0 results');
  await page.getByRole('button', { name: 'Clear search and filters' }).click();
  await expect.poll(text).toBe('13 results');
  await page.getByRole('checkbox', { name: /^Agents/ }).check();
  await expect.poll(text).toBe('1 result');
});

// The spec asks for 360 px. WCAG 1.4.10 asks for 320 px, which is also 1280 px with a zoom of 400%.
for (const width of [360, 320]) {
  test(`Screens: no page scrolls to the side at ${width} px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 740 });
    for (const [name, address, text] of PAGES) {
      await open(page, address, text);
      const showFilters = page.getByRole('button', { name: 'Show filters' });
      if (await showFilters.isVisible()) await showFilters.click();
      expect(await page.evaluate(() => document.documentElement.scrollWidth), name).toBeLessThanOrEqual(width);
    }
  });
}

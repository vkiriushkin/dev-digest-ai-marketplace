import type { Page } from '@playwright/test';
import { expect, test } from '../playwright.config.ts';

const HOME = '/dev-digest-ai-marketplace/';
const ALL = 13;

const field = (page: Page) => page.getByRole('searchbox', { name: 'What do you need?' });
const count = (page: Page) => page.getByRole('status');
const cards = (page: Page) => page.getByRole('article');
/** The card of one artifact, by its address. */
const card = (page: Page, path: string) => cards(page).filter({ has: page.locator(`a[href="${HOME}${path}/"]`) });
/** The number in the name is the number of results. */
const filter = (page: Page, group: string, value: string) =>
  page.getByRole('group', { name: group }).getByRole('checkbox', { name: new RegExp(`^${value} \\d+$`) });
/** The addresses of the cards, in their order. */
const list = (page: Page) =>
  cards(page)
    .getByRole('link')
    .evaluateAll((links) => links.map((link) => link.getAttribute('href')));

async function open(page: Page, address = './') {
  await page.goto(address);
  await expect(count(page)).toHaveText(/result/);
}

test('AC-8: a card of each type shows the type, name, plugin name and description', async ({ page }) => {
  await open(page);
  await expect(page).toHaveTitle('Plugin catalog · dev-digest-ai-marketplace');
  await expect(cards(page)).toHaveCount(ALL);
  const plugin = 'plugins/complete-tools';
  // path, type, name, plugin name, description
  const expected = [
    [plugin, 'plugin', 'complete-tools', 'complete-tools', 'Designs and checks database tables'],
    [`${plugin}/skills/table-design`, 'skill', 'table-design', 'in complete-tools', 'when designing or reviewing'],
    [`${plugin}/commands/release-notes`, 'command', 'release-notes', 'in complete-tools', 'Writes release notes'],
    [`${plugin}/agents/schema-reviewer`, 'agent', 'schema-reviewer', 'in complete-tools', 'Reviews a database schema'],
    [`${plugin}/hooks`, 'hooks', 'complete-tools hooks', 'in complete-tools', 'Checks a file after each change'],
    [`${plugin}/mcp/table-info`, 'MCP server', 'table-info', 'in complete-tools', 'No description'],
  ];
  for (const [path, type, name, from, description] of expected) {
    const item = card(page, path);
    await expect(item.getByRole('link', { name, exact: true })).toBeVisible();
    await expect(item.getByText(type, { exact: true })).toBeVisible();
    // On the card of a plugin, the same text is also in the link.
    await expect(item.getByText(from, { exact: true }).first()).toBeVisible();
    await expect(item.getByRole('paragraph')).toContainText(description);
  }
});

test('AC-8: two skills with one name have two cards with different plugin names', async ({ page }) => {
  await open(page, '?q=table-design&type=skill');
  await expect(card(page, 'plugins/complete-tools/skills/table-design')).toContainText('in complete-tools');
  await expect(card(page, 'plugins/needs-others/skills/table-design')).toContainText('in needs-others');
});

test('AC-8: text from a plugin is shown as text', async ({ page }) => {
  await open(page);
  await expect(card(page, 'plugins/untrusted-text')).toContainText('Text with <b>tags</b>, "quotes" & signs');
  await expect(cards(page).locator('b, em')).toHaveCount(0);
});

test('AC-9: a matched word is highlighted in the name and the description', async ({ page }) => {
  await open(page);
  await field(page).fill('I need a skill for tables');
  const item = card(page, 'plugins/complete-tools');
  await expect(item.locator('mark')).toHaveText(['tables']);
  await expect(item).not.toContainText('In the text:');

  await field(page).fill('schema');
  await expect(card(page, 'plugins/complete-tools/agents/schema-reviewer').locator('mark')).toHaveText([
    'schema',
    'schema',
  ]);
});

test('AC-9: a word that is only in the full text is highlighted with the words around it', async ({ page }) => {
  await open(page);
  await field(page).fill('cardinality');
  await expect(count(page)).toHaveText('1 result');
  await expect(cards(page).locator('mark')).toHaveText('cardinality');
  await expect(cards(page)).toContainText(/In the text: ….*Check the cardinality of the column first.*…/);
});

test('AC-9: a word that is only in the keywords is highlighted in the keywords', async ({ page }) => {
  await open(page);
  await field(page).fill('warehouse');
  const item = card(page, 'plugins/complete-tools/mcp/table-info');
  await expect(item).toContainText('Keywords: database, schema, warehouse');
  await expect(item.locator('mark')).toHaveText('warehouse');
});

test('AC-9: a full text is loaded only when its card is on the screen, and only once', async ({ page }) => {
  const loaded: string[] = [];
  page.on('request', (request) => {
    const file = request.url().split('/data/plugins/')[1];
    if (file) loaded.push(file);
  });
  await page.setViewportSize({ width: 360, height: 500 });
  await open(page, '?q=use');
  const last = cards(page).last();
  await expect(card(page, 'plugins/simple-skill/skills/plain-words')).toHaveCount(1);
  // The first cards match in the description, so nothing is needed yet.
  await page.waitForLoadState('networkidle');
  expect(loaded).toEqual([]);

  await last.scrollIntoViewIfNeeded();
  await expect(last).toContainText('In the text:');
  await field(page).fill('');
  await expect(count(page)).toHaveText(`${ALL} results`);
  await field(page).fill('use');
  await last.scrollIntoViewIfNeeded();
  await expect(last).toContainText('In the text:');
  expect(new Set(loaded).size).toBe(loaded.length);
});

test('AC-9: when a full text does not load, the card stays without it', async ({ page }) => {
  await page.route('**/data/plugins/**', (route) => route.abort());
  await open(page);
  const failed = page.waitForEvent('requestfailed');
  await field(page).fill('cardinality');
  await failed;
  await expect(cards(page).getByRole('link')).toHaveText('table-design');
  await expect(cards(page)).not.toContainText('In the text:');
});

test('AC-10: two types show both types', async ({ page }) => {
  await open(page);
  await filter(page, 'Type', 'Commands').check();
  await filter(page, 'Type', 'Agents').check();
  await expect(count(page)).toHaveText('2 results');
  expect(await list(page)).toEqual([
    `${HOME}plugins/complete-tools/commands/release-notes/`,
    `${HOME}plugins/complete-tools/agents/schema-reviewer/`,
  ]);
});

test('AC-10: a type and a plugin show only this type in this plugin', async ({ page }) => {
  await open(page);
  await filter(page, 'Type', 'Skills').check();
  await filter(page, 'Plugin', 'needs-others').check();
  await expect(count(page)).toHaveText('1 result');
  expect(await list(page)).toEqual([`${HOME}plugins/needs-others/skills/table-design/`]);
});

test('AC-10: a category hides artifacts without a category, and the numbers follow the filters', async ({ page }) => {
  await open(page);
  await expect(filter(page, 'Type', 'Skills')).toHaveAccessibleName('Skills 5');
  await filter(page, 'Category', 'writing').check();
  await expect(count(page)).toHaveText('2 results');
  await expect(filter(page, 'Type', 'Skills')).toHaveAccessibleName('Skills 1');
  // A number of the same group tells what another choice adds.
  await expect(filter(page, 'Category', 'security')).toHaveAccessibleName('security 2');
  await filter(page, 'Category', 'writing').uncheck();
  await expect(count(page)).toHaveText(`${ALL} results`);
});

test('AC-10: on a small screen, the filters are behind a button', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await open(page);
  const skills = filter(page, 'Type', 'Skills');
  await expect(skills).toBeHidden();
  await page.getByRole('button', { name: 'Show filters', exact: true }).click();
  await skills.check();
  await expect(count(page)).toHaveText('5 results');
  await page.getByRole('button', { name: 'Hide filters (1)' }).click();
  await expect(skills).toBeHidden();
  await expect(page.getByRole('button', { name: 'Show filters (1)' })).toHaveAttribute('aria-expanded', 'false');
});

test('AC-11: a copied address shows the same query, filters and results', async ({ page, context }) => {
  await open(page);
  await field(page).fill('table & "design" #1 таблиця');
  await filter(page, 'Type', 'Skills').check();
  await filter(page, 'Plugin', 'complete-tools').check();
  await expect(page).toHaveURL(/type=skill&plugin=complete-tools$/);
  await expect(count(page)).toHaveText('2 results');

  const copy = await context.newPage();
  await open(copy, page.url());
  await expect(field(copy)).toHaveValue('table & "design" #1 таблиця');
  await expect(filter(copy, 'Type', 'Skills')).toBeChecked();
  await expect(filter(copy, 'Plugin', 'complete-tools')).toBeChecked();
  expect(await list(copy)).toEqual(await list(page));
});

test('AC-11: the Back button returns to the same list, also right after the last change', async ({ page }) => {
  await open(page);
  await filter(page, 'Type', 'Skills').check();
  await field(page).fill('table');
  // In one step, so that the address has no time to change before the click.
  const before = await page.evaluate(() => {
    const links = [...document.querySelectorAll<HTMLAnchorElement>('article a')];
    links[0].click();
    return { address: location.search, list: links.map((link) => link.getAttribute('href')) };
  });
  expect(before.address).toBe('');
  await page.waitForURL('**/plugins/**');
  await page.goBack();
  await expect(field(page)).toHaveValue('table');
  await expect(filter(page, 'Type', 'Skills')).toBeChecked();
  expect(await list(page)).toEqual(before.list);
});

test('AC-11: "Clear search and filters" also clears the address', async ({ page }) => {
  await open(page, '?q=table&type=skill');
  await page.getByRole('button', { name: 'Clear search and filters' }).click();
  await expect(count(page)).toHaveText(`${ALL} results`);
  await expect(field(page)).toBeFocused();
  await expect(page).toHaveURL(new RegExp(`${HOME}$`));
  await expect(page.getByRole('button', { name: 'Clear search and filters' })).toHaveCount(0);
});

test('AC-18: "Nothing found." has both actions', async ({ page }) => {
  await open(page, '?q=kubernetes&type=skill');
  await expect(page.getByRole('heading', { name: 'Nothing found.' })).toBeVisible();
  await expect(count(page)).toHaveText('0 results');
  await expect(page.getByRole('link', { name: 'Request it on GitHub' })).toHaveAttribute(
    'href',
    'https://github.com/vkiriushkin/dev-digest-ai-marketplace/issues/new?title=Request%3A+kubernetes',
  );
  await page.getByRole('button', { name: 'Clear search and filters' }).click();
  await expect(cards(page)).toHaveCount(ALL);
  await expect(field(page)).toHaveValue('');
});

test('AC-18: a Ukrainian query and an unknown filter value find nothing', async ({ page }) => {
  await open(page, '?q=база+даних');
  await expect(page.getByRole('heading', { name: 'Nothing found.' })).toBeVisible();
  await open(page, '?plugin=removed');
  await expect(page.getByRole('heading', { name: 'Nothing found.' })).toBeVisible();
});

test('AC-18: a marketplace without plugins shows "No plugins yet."', async ({ page }) => {
  await page.route('**/data/catalog.json', (route) =>
    route.fulfill({ json: { schema: 1, marketplace: 'empty', repository: 'owner/empty', artifacts: [] } }),
  );
  await page.route('**/data/words.txt', (route) => route.fulfill({ body: '' }));
  await page.goto('./');
  await expect(page.getByRole('heading', { name: 'No plugins yet.' })).toBeVisible();
  await expect(page.getByRole('checkbox')).toHaveCount(0);
});

for (const file of ['catalog.json', 'words.txt']) {
  test(`AC-18: when ${file} does not load, "Try again" loads it`, async ({ page }) => {
    await page.route(`**/data/${file}`, (route) => route.abort(), { times: 1 });
    await page.goto('./?q=table&type=skill');
    await expect(page.getByRole('alert')).toContainText('The catalog could not be loaded.');
    await page.getByRole('button', { name: 'Try again' }).click();
    // The query and the filters stay.
    await expect(count(page)).toHaveText('3 results');
    await expect(field(page)).toHaveValue('table');
    await expect(page.getByRole('alert')).toHaveCount(0);
  });
}

test('AC-19: the request link holds the query, also with special characters', async ({ page }) => {
  await open(page);
  for (const query of [`kubernetes & helm #zeta "kafka" % + ?=`, 'допомога 😀']) {
    await field(page).fill(query);
    const link = page.getByRole('link', { name: 'Request it on GitHub' });
    await expect(link).toBeVisible();
    const address = new URL((await link.getAttribute('href'))!);
    expect(address.origin + address.pathname).toBe(
      'https://github.com/vkiriushkin/dev-digest-ai-marketplace/issues/new',
    );
    expect([...address.searchParams]).toEqual([['title', `Request: ${query}`]]);
    expect(address.hash).toBe('');
  }
});

test('Limits: the search field accepts 200 characters', async ({ page }) => {
  await open(page);
  await field(page).pressSequentially('z'.repeat(205));
  await expect(field(page)).toHaveValue('z'.repeat(200));
});

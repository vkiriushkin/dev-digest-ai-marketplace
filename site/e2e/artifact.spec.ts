import type { Page } from '@playwright/test';
import { expect, test } from '../playwright.config.ts';

const BASE = '/dev-digest-ai-marketplace/';
const GITHUB = 'https://github.com/vkiriushkin/dev-digest-ai-marketplace';
const ADD = '/plugin marketplace add vkiriushkin/dev-digest-ai-marketplace';

/** One page of each type, with a piece of its full text */
const PAGES = [
  ['plugins/complete-tools/', 'plugin', 'complete-tools', 'Designs and checks database tables.'],
  ['plugins/complete-tools/skills/table-design/', 'skill', 'table-design', 'Check the cardinality of the column first.'],
  ['plugins/complete-tools/commands/release-notes/', 'command', 'release-notes', 'Read the commits since the last tag.'],
  ['plugins/complete-tools/agents/schema-reviewer/', 'agent', 'schema-reviewer', 'You review a database schema.'],
  ['plugins/complete-tools/hooks/', 'hooks', 'complete-tools hooks', '"PostToolUse"'],
  ['plugins/complete-tools/mcp/table-info/', 'MCP server', 'table-info', '"table-info": {'],
] as const;

const fullText = (page: Page) => page.locator('section', { has: page.getByRole('heading', { name: 'Full text' }) });

/** A row of "What it does on your machine" */
const fact = (page: Page, name: string) =>
  page.locator('dl > div').filter({ has: page.getByRole('term').getByText(name, { exact: true }) }).getByRole('definition');

/** Opens a page with another full text. */
async function openWithText(page: Page, text: string) {
  await page.route('**/data/plugins/simple-skill.json', async (route) => {
    const data = await (await route.fetch()).json();
    await route.fulfill({ json: { ...data, fullText: text } });
  });
  await page.goto('plugins/simple-skill/');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('simple-skill');
}

test.describe('page', () => {
  for (const [path, type, name, text] of PAGES) {
    test(`AC-12: the address of type "${type}" opens directly with the status 200 and the full text`, async ({ page }) => {
      const response = await page.goto(path);
      expect(response?.status()).toBe(200);
      await expect(page).toHaveTitle(new RegExp(`^${name}.* · dev-digest-ai-marketplace$`));
      await expect(page.getByRole('heading', { level: 1 })).toHaveText(name);
      await expect(page.locator('.intro .type-label')).toHaveText(type);
      await expect(fullText(page)).toContainText(text);
      await expect(page.getByRole('link', { name: 'Back to the catalog' })).toHaveAttribute('href', BASE);
    });
  }

  test('AC-12: two skills with one name have two pages', async ({ page }) => {
    await page.goto('plugins/complete-tools/skills/table-design/');
    await expect(fullText(page)).toContainText('Give each table a primary key.');
    await expect(page.locator('.intro')).toContainText('when designing or reviewing a table');
    await page.goto('plugins/needs-others/skills/table-design/');
    await expect(fullText(page)).toContainText('Say what one row of the table is.');
    await expect(page.locator('.intro')).toContainText('when writing a page that explains a table');
  });

  test('AC-12: an address with index.html works too, and a missing description has a text', async ({ page }) => {
    await page.goto('plugins/simple-skill/skills/plain-words/index.html');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('plain-words');
    await expect(page.locator('.intro')).toContainText('No description');
  });

  test('AC-12: an artifact without a text says so', async ({ page }) => {
    await openWithText(page, ' \n');
    await expect(fullText(page)).toContainText('This artifact has no text.');
  });

  test('AC-13: a skill links to its file, and a plugin links to its folder', async ({ page }) => {
    await page.goto('plugins/complete-tools/skills/table-design/');
    await expect(page.getByRole('link', { name: 'View SKILL.md on GitHub' })).toHaveAttribute(
      'href',
      `${GITHUB}/blob/main/plugins/complete-tools/skills/table-design/SKILL.md`,
    );
    await page.goto('plugins/complete-tools/');
    await expect(page.getByRole('link', { name: 'View the plugin folder on GitHub' })).toHaveAttribute(
      'href',
      `${GITHUB}/tree/main/plugins/complete-tools`,
    );
  });

  test('AC-18: when the data does not load, "Try again" loads it', async ({ page }) => {
    let blocked = true;
    await page.route('**/data/**', (route) => (blocked ? route.abort() : route.continue()));
    await page.goto('plugins/simple-skill/');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('The catalog could not be loaded.');
    blocked = false;
    await page.getByRole('button', { name: 'Try again' }).click();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('simple-skill');
  });
});

test.describe('untrusted text', () => {
  test('AC-12: no script runs, nothing loads from another host, and raw HTML is visible', async ({ page, baseURL }) => {
    const foreign: string[] = [];
    page.on('request', (request) => {
      if (new URL(request.url()).origin !== new URL(baseURL!).origin) foreign.push(request.url());
    });
    await page.goto('plugins/untrusted-text/');
    const text = fullText(page);
    for (const visible of [
      '<!-- A hidden comment for an AI model. The visitor must see it. -->',
      "<script>document.title = 'raw script ran';</script>",
      '<img src="https://images.example.com/raw.png" alt="raw image"',
      'Image: A picture from another host',
    ]) {
      await expect(text.getByText(visible)).toBeVisible();
    }
    await expect(text.locator('script, img, iframe, style')).toHaveCount(0);
    await expect(page.locator('.intro')).toContainText('Text with <b>tags</b>, "quotes" & signs that must stay text');
    await page.waitForLoadState('networkidle');
    await expect(page).toHaveTitle('untrusted-text (plugin) · dev-digest-ai-marketplace');
    expect(foreign).toEqual([]);
  });

  test('AC-12: the font does not join the signs of a comment or a command', async ({ page }) => {
    await page.goto('plugins/complete-tools/hooks/');
    for (const code of await page.locator('code').all()) await expect(code).toHaveCSS('font-variant-ligatures', 'none');
    await page.goto('plugins/untrusted-text/');
    const comment = fullText(page).getByText('<!-- A hidden comment');
    await expect(comment).toHaveCSS('font-variant-ligatures', 'none');
  });

  test('AC-12: raw HTML gets no click handler', async ({ page }) => {
    await page.goto('plugins/untrusted-text/skills/raw-html/');
    await fullText(page).getByText('This tag must be visible as text.').click();
    await expect(fullText(page)).toContainText(`<div onclick="document.title = 'click ran'">`);
    await expect(page).toHaveTitle('raw-html (skill) · dev-digest-ai-marketplace');
  });

  test('AC-12: only http, https and #anchor links work', async ({ page }) => {
    await page.goto('plugins/untrusted-text/');
    const text = fullText(page);
    await expect(text.getByRole('link')).toHaveText(['A link to a part of this page', 'A normal link']);
    for (const refused of ['A script link', 'A data link', 'A relative link']) {
      await expect(text.getByText(refused)).toBeVisible();
    }
    const normal = text.getByRole('link', { name: 'A normal link' });
    await expect(normal).toHaveAttribute('href', 'https://example.com/');
    await expect(normal).toHaveAttribute('rel', 'noopener noreferrer');

    await text.getByRole('link', { name: 'A link to a part of this page' }).click();
    await expect(page).toHaveURL(/#text-wide-table$/);
    await expect(page.locator('#text-wide-table')).toHaveText('Wide table');
    await expect(page.locator('#text-wide-table')).toBeInViewport();
  });

  test('AC-12: links that Markdown makes from plain addresses follow the same rules', async ({ page }) => {
    await openWithText(
      page,
      'www.example.com and https://example.org/a and name@example.com and <mailto:b@example.com>\n\n' +
        '<javascript:document.title=1> and [by name][x] and ![picture][x]\n\n[x]: javascript:document.title=2 "The title"',
    );
    const links = fullText(page).getByRole('link');
    await expect(links).toHaveText(['www.example.com', 'https://example.org/a']);
    await expect(links.first()).toHaveAttribute('href', 'http://www.example.com');
    await expect(links.first()).toHaveAttribute('rel', 'noopener noreferrer');
    await expect(fullText(page)).toContainText('name@example.com');
    await expect(fullText(page)).toContainText('Image: picture · The title');
  });

  test('AC-12: comments that Markdown hides are visible', async ({ page }) => {
    await openWithText(
      page,
      [
        '[//]: # (secret one)',
        'A [link] and a note[^used] <!-- secret two --> in a line.',
        '- item\n\n  <!-- secret three -->',
        '> [note]: https://example.com "secret four"',
        '[link]: https://example.com/',
        '[link]: https://example.com/ "secret five"',
        '[^used]: The note uses [another][in-note].',
        '[in-note]: https://example.org/',
        '[^unused]: secret six [^loop]',
        '[^loop]: secret seven [^loop]',
        '```js secret eight\ncode\n```',
      ].join('\n\n'),
    );
    for (const word of ['one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight']) {
      await expect(fullText(page).getByText(`secret ${word}`)).toBeVisible();
    }
    // An address that a link uses is not shown a second time.
    await expect(fullText(page).getByText('[link]: https://example.com/')).toHaveCount(1);
    await expect(fullText(page).getByText('[in-note]:')).toHaveCount(0);
  });

  test('AC-12: footnotes work, and each id from the text has the prefix', async ({ page }) => {
    await openWithText(page, '# root\n\n## note:fn-1\n\n## root\n\nText[^1] and again[^1].\n\n[^1]: The note.\n');
    const text = fullText(page);
    await expect(text.getByRole('heading', { level: 3 })).toHaveText(['root', 'Footnotes']);
    await expect(text.getByRole('heading', { level: 4 })).toHaveText(['note:fn-1', 'root']);
    const ids = await text.locator('[id]').evaluateAll((elements) => elements.map((element) => element.id));
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of ids) expect(id).toMatch(/^text-/);
    // Each link inside the page has its target.
    const targets = await text
      .locator('a')
      .evaluateAll((links) => links.map((link) => document.getElementById(link.getAttribute('href')!.slice(1))?.tagName));
    expect(targets).toEqual(['LI', 'LI', 'A', 'A']);
    await expect(text.getByRole('link', { name: 'Back to the text of note 1' })).toHaveCount(2);
  });

  test('AC-12: headings of the text start at level 3', async ({ page }) => {
    await openWithText(page, '## First\n\n#### Second\n\n###### Third\n');
    await expect(fullText(page).locator('.markdown :is(h1, h2, h3, h4, h5, h6)')).toHaveText(['First', 'Second', 'Third']);
    await expect(fullText(page).getByRole('heading', { level: 3 })).toHaveText('First');
    await expect(fullText(page).getByRole('heading', { level: 5 })).toHaveText('Second');
  });

  test('AC-12: a task list and the alignment of a table work with the security policy', async ({ page }) => {
    await openWithText(page, '- [x] Done\n- [ ] Open\n\n| A | B |\n|:-:|--:|\n| 1 | 2 |\n');
    await expect(fullText(page).getByRole('listitem')).toHaveText(['☑ Done', '☐ Open']);
    await expect(page.getByRole('cell', { name: '1' })).toHaveCSS('text-align', 'center');
    await expect(page.getByRole('cell', { name: '2' })).toHaveCSS('text-align', 'right');
  });

  test('AC-12: a wide table scrolls in its box, also with the keyboard', async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 740 });
    await page.goto('plugins/untrusted-text/');
    const box = page.getByRole('group', { name: 'Table' });
    await box.focus();
    await page.keyboard.press('ArrowRight');
    await expect.poll(() => box.evaluate((element) => element.scrollLeft)).toBeGreaterThan(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(360);
  });
});

test.describe('what it does on your machine', () => {
  test('AC-14: a plugin with every fact shows them all', async ({ page }) => {
    await page.goto('plugins/complete-tools/');
    await expect(page.getByRole('term')).toHaveText([
      'Hooks',
      'MCP servers',
      'Agent tools',
      'Agent model',
      'Skill start',
      'Script files',
      'Other parts',
      'Other plugins',
    ]);
    const items = (name: string) => fact(page, name).getByRole('listitem');
    await expect(items('Hooks')).toHaveText([
      'PostToolUse, for Write|Edit, runsnode ${CLAUDE_PLUGIN_ROOT}/scripts/check-file.mjs --quiet',
      'Stop, asks a modelDid the answer name each changed table?',
      'PreToolUse, after the skill naming-rules starts, for Bash, runs"${CLAUDE_PLUGIN_ROOT}"/scripts/check-names.sh',
    ]);
    await expect(items('MCP servers')).toHaveText(['table-info runsnode ${CLAUDE_PLUGIN_ROOT}/scripts/server.mjs']);
    await expect(items('Agent tools')).toHaveText(['schema-reviewer: Read, Grep, Glob']);
    await expect(items('Agent model')).toHaveText(['schema-reviewer: sonnet']);
    await expect(items('Skill start')).toHaveText([
      'naming-rules: Only Claude can start it',
      'table-design: You or Claude can start it',
      'release-notes: Only you can start it',
    ]);
    await expect(items('Script files')).toHaveText([
      'bin/table-check',
      'scripts/check-file.mjs',
      'scripts/check-names.sh',
      'scripts/server.mjs',
      'scripts/watch.sh',
    ]);
    await expect(items('Other parts')).toHaveText([
      'Background monitor: schema-changes"${CLAUDE_PLUGIN_ROOT}"/scripts/watch.sh',
      'Output style: short-answers',
      'Value that the plugin asks you for: table_prefixTable prefix',
      'Program in the command path: bin/table-check',
    ]);
    await expect(fact(page, 'Other plugins')).toHaveText('None');
  });

  test('AC-14: a plugin with one simple skill shows "None"', async ({ page }) => {
    await page.goto('plugins/simple-skill/');
    for (const name of ['Hooks', 'MCP servers', 'Agent tools', 'Agent model', 'Script files', 'Other parts', 'Other plugins']) {
      await expect(fact(page, name)).toHaveText('None');
    }
    await expect(fact(page, 'Skill start')).toHaveText('plain-words: You or Claude can start it');
  });

  test('AC-14: a plugin that depends on another one links to its page', async ({ page }) => {
    await page.goto('plugins/needs-others/');
    await fact(page, 'Other plugins').getByRole('link', { name: 'simple-skill' }).click();
    await expect(page).toHaveURL(/\/plugins\/simple-skill\/$/);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('simple-skill');
  });

  test('AC-14: the page of a component shows the facts of the whole plugin', async ({ page }) => {
    await page.goto('plugins/complete-tools/skills/table-design/');
    await expect(page.getByText('These facts cover the whole plugin')).toBeVisible();
    await expect(fact(page, 'Hooks').getByRole('listitem')).toHaveCount(3);
  });

  test('AC-14: an MCP server with an address shows it, and the command for its headers', async ({ page }) => {
    await page.route('**/data/plugins/simple-skill.json', async (route) => {
      const data = await (await route.fetch()).json();
      data.facts.mcpServers = [
        { name: 'far', kind: 'url', value: 'https://mcp.example.com/', headersCommand: 'get-token  --all' },
      ];
      await route.fulfill({ json: data });
    });
    await page.goto('plugins/simple-skill/');
    await expect(fact(page, 'MCP servers')).toContainText('far connects to');
    await expect(fact(page, 'MCP servers').locator('code')).toHaveText(['https://mcp.example.com/', 'get-token  --all']);
    await expect(fact(page, 'MCP servers')).toContainText('To create the request headers, it runs');
  });
});

test.describe('install', () => {
  const commands = (page: Page) => page.locator('.install code');

  test('AC-15: both commands are shown in the right order, on a plugin page and on a component page', async ({ page }) => {
    await page.goto('plugins/complete-tools/');
    await expect(commands(page)).toHaveText([ADD, '/plugin install complete-tools@sample-marketplace']);
    await page.goto('plugins/needs-others/skills/table-design/');
    await expect(commands(page)).toHaveText([ADD, '/plugin install needs-others@sample-marketplace']);
  });

  test('AC-16: Copy copies exactly the command and shows "Copied" for two seconds', async ({ page, context }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    await page.clock.install();
    await page.goto('plugins/complete-tools/');
    const buttons = page.locator('.install button');
    await expect(buttons).toHaveText(['Copy', 'Copy']);
    for (const index of [0, 1]) {
      const command = await commands(page).nth(index).textContent();
      await buttons.nth(index).click();
      await expect(buttons.nth(index)).toHaveText('Copied');
      await expect(buttons.nth(1 - index)).toHaveText('Copy');
      await expect(page.getByRole('status').nth(index)).toHaveText(`Copied ${command}`);
      expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(command);
      await page.clock.fastForward(2100);
      await expect(buttons.nth(index)).toHaveText('Copy');
      await expect(page.getByRole('status').nth(index)).toBeEmpty();
    }
  });

  for (const [name, breakClipboard] of [
    ['blocks the clipboard', () => (navigator.clipboard.writeText = () => Promise.reject(new Error('blocked')))],
    ['has no clipboard', () => Object.defineProperty(navigator, 'clipboard', { value: undefined })],
  ] as const) {
    test(`AC-16: when the browser ${name}, "Copied" does not appear`, async ({ page }) => {
      await page.addInitScript(breakClipboard);
      await page.goto('plugins/complete-tools/');
      const button = page.locator('.install button').first();
      await button.click();
      // Time for a wrong label to appear.
      await page.waitForTimeout(300);
      await expect(button).toHaveText('Copy');
      await expect(page.getByRole('status').first()).toBeEmpty();
    });
  }

  test('AC-17: the page of a skill names the plugin and lists its other components', async ({ page }) => {
    await page.goto('plugins/complete-tools/skills/table-design/');
    await expect(page.locator('.install')).toContainText(
      'This installs the whole plugin complete-tools, not only this skill.',
    );
    await expect(page.locator('.install').getByRole('link')).toHaveAttribute('href', `${BASE}plugins/complete-tools/`);
    const list = page.locator('section', { has: page.getByRole('heading', { name: 'Also in this plugin' }) });
    await expect(list.getByRole('listitem')).toHaveText([
      'naming-rulesskill',
      'release-notescommand',
      'schema-revieweragent',
      'complete-tools hookshooks',
      'table-infoMCP server',
    ]);
    await list.getByRole('link', { name: 'schema-reviewer' }).click();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('schema-reviewer');
  });

  test('AC-17: the page of a plugin lists its components, without the text about the whole plugin', async ({ page }) => {
    await page.goto('plugins/complete-tools/');
    const list = page.locator('section', { has: page.getByRole('heading', { name: 'In this plugin', exact: true }) });
    await expect(list.getByRole('listitem')).toHaveCount(6);
    await expect(page.getByText('This installs the whole plugin')).toHaveCount(0);
    await expect(page.getByText('Also in this plugin')).toHaveCount(0);
  });

  test('AC-17: a component without others has no empty list', async ({ page }) => {
    await page.goto('plugins/simple-skill/skills/plain-words/');
    await expect(page.locator('.install')).toContainText('not only this skill.');
    await expect(page.getByText('Also in this plugin')).toHaveCount(0);
  });
});

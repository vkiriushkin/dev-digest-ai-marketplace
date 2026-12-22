import { cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import type { Page } from '@playwright/test';
import { buildIndex } from '../../scripts/build-index.mjs';
import { expect, test } from '../playwright.config.ts';
import { createSiteServer } from '../scripts/serve.mjs';
import type { Catalog } from '../src/shared/types.ts';
import { ARTIFACTS, words, writeLargeMarketplace } from './large-marketplace.ts';

const BASE = '/dev-digest-ai-marketplace/';

const field = (page: Page) => page.getByRole('searchbox', { name: 'What do you need?' });
const results = (page: Page) => page.getByRole('status');

// To record a trace, Playwright copies the page after each action. With 500 cards, this takes 200 ms and spoils the
// measurements.
test.use({ trace: 'off' });

/** For the report of the run */
function note(text: string) {
  console.log(`  ${text}`);
  test.info().annotations.push({ type: 'measured', description: text });
}

test.describe('500 artifacts', () => {
  // One worker, so that the data is made once and the measurements do not disturb each other.
  test.describe.configure({ mode: 'serial' });

  const MAX_BYTES = 1_000_000;
  const MAX_MS = 100;
  const TRIES = 5;
  /**
   * The time of `referenceWork` on a mid-range laptop: two times the time of an Apple M5. The limit is for such a
   * laptop, and the machines of GitHub Actions differ a lot. So the test compares each time with this work.
   */
  const LAPTOP_WORK_MS = 80;

  let folder: string;
  let server: Server;
  let address: string;
  let artifactPath: string;

  test.beforeAll(async () => {
    folder = mkdtempSync(join(tmpdir(), 'large-marketplace-'));
    const marketplace = join(folder, 'marketplace');
    const site = join(folder, 'site');
    writeLargeMarketplace(marketplace);
    // The tested build of the site, with other data. This server compresses files as GitHub Pages does.
    const sample = join(import.meta.dirname, '../dist-sample');
    cpSync(sample, site, { recursive: true, filter: (path) => path !== join(sample, 'data') });
    const files = buildIndex(marketplace);
    for (const [file, text] of files) {
      mkdirSync(dirname(join(site, file)), { recursive: true });
      writeFileSync(join(site, file), text);
    }
    const { artifacts } = JSON.parse(files.get('data/catalog.json')!) as Catalog;
    expect(artifacts).toHaveLength(ARTIFACTS);
    artifactPath = artifacts[1].path;
    // All artifact pages have the same HTML, apart from the title.
    cpSync(join(sample, 'plugins/simple-skill/index.html'), join(site, artifactPath, 'index.html'));

    server = createSiteServer(site);
    await new Promise<void>((done) => server.listen(0, 'localhost', done));
    address = `http://localhost:${(server.address() as AddressInfo).port}${BASE}`;
  });

  test.afterAll(async () => {
    server?.closeAllConnections();
    server?.close();
    if (folder) rmSync(folder, { recursive: true });
  });

  /** Opens a page with an empty browser cache. Returns the bytes on the network, with the headers. */
  async function firstLoad(page: Page, url: string, ready: () => Promise<void>) {
    const finished: Promise<[string, number]>[] = [];
    page.on('requestfinished', (request) => {
      const name = new URL(request.url()).pathname.replace(BASE, '');
      finished.push(request.sizes().then((sizes) => [name, sizes.responseBodySize + sizes.responseHeadersSize]));
    });
    await page.goto(url);
    await ready();
    await page.evaluate(() => document.fonts.ready);
    await page.waitForLoadState('networkidle');
    const files = new Map(await Promise.all(finished));
    const total = [...files.values()].reduce((sum, size) => sum + size, 0);
    return { files, total };
  }

  test('Performance: the first load of the catalog is at most 1 MB', async ({ page }) => {
    const { files, total } = await firstLoad(page, address, () =>
      expect(results(page)).toHaveText(`${ARTIFACTS} results`),
    );
    const names = [...files.keys()].join('\n');
    // The page, the code, the styles, the fonts and the data are all in the sum.
    for (const part of [/^$/m, /\.js$/m, /\.css$/m, /inter.*\.woff2$/m, /^data\/catalog\.json$/m, /^data\/words\.txt$/m]) {
      expect(names).toMatch(part);
    }
    const kb = (size: number) => `${Math.round(size / 1000)} KB`;
    const largest = [...files].sort((a, b) => b[1] - a[1]).slice(0, 5);
    note(`first load: ${kb(total)} (${largest.map(([name, size]) => `${name} ${kb(size)}`).join(', ')})`);
    expect(total).toBeLessThanOrEqual(MAX_BYTES);
  });

  test('Performance: the first load of an artifact page is at most 1 MB', async ({ page }) => {
    const { total } = await firstLoad(page, `${address}${artifactPath}/`, () =>
      expect(page.getByRole('heading', { name: 'Full text' })).toBeVisible(),
    );
    note(`first load of an artifact page: ${Math.round(total / 1000)} KB`);
    expect(total).toBeLessThanOrEqual(MAX_BYTES);
  });

  const [common] = words;
  const rare = words.slice(5000).find((word) => word.length >= 7)!;
  const several = words.filter((word) => word.length >= 5).slice(100, 108);
  /** What the change is, the query before it, and the query after it */
  const CHANGES = [
    ['one letter, from all cards', '', common[0]],
    ['a common word, from no cards', 'zzzzz', common],
    ['a rare word', 'zzzzz', rare],
    ['a rare word with a wrong letter', 'zzzzz', `${rare.slice(0, 3)}q${rare.slice(4)}`],
    ['eight words', 'zzzzz', several.join(' ')],
    ['back to the empty query', 'zzzzz', ''],
  ] as const;

  test('Performance: results change within 100 ms after the last key', async ({ page }) => {
    test.setTimeout(90_000); // on a slow machine
    await page.goto(address);
    await expect(results(page)).toHaveText(`${ARTIFACTS} results`);
    const best = new Map<string, number>();
    for (const [name, before, after] of CHANGES) {
      const old = await cardsFor(page, before);
      const expected = await cardsFor(page, after);
      expect(old, name).not.toBe(expected);
      const times: number[] = [];
      const work: number[] = [];
      for (let i = 0; i < TRIES; i++) {
        await field(page).fill(before);
        await expect.poll(() => page.evaluate(listCards)).toBe(old);
        work.push(await page.evaluate(referenceWork));
        times.push(await timeOfChange(page, after, expected));
      }
      // Other programs on the machine only add time. So the best try shows the time of the site itself, and one slow
      // moment does not fail the test.
      const onLaptop = (Math.min(...times) * LAPTOP_WORK_MS) / Math.min(...work);
      best.set(name, onLaptop);
      const all = times.map((time) => time.toFixed()).join(', ');
      const reference = Math.min(...work).toFixed(1);
      note(
        `${name} (${await results(page).textContent()}): ${onLaptop.toFixed()} ms on a mid-range laptop ` +
          `(here ${all} ms, reference work ${reference} ms)`,
      );
    }
    for (const [name, time] of best) expect(time, name).toBeLessThanOrEqual(MAX_MS);
  });

  /** The addresses of the cards for a query, when the page does not change any more. */
  async function cardsFor(page: Page, query: string): Promise<string> {
    await field(page).fill(query);
    let old: string | undefined;
    let now = await page.evaluate(listCards);
    while (now !== old) {
      await page.waitForTimeout(300);
      [old, now] = [now, await page.evaluate(listCards)];
    }
    return now;
  }

  /** From the change of the field to the first picture with the new cards, in milliseconds. */
  async function timeOfChange(page: Page, query: string, expected: string): Promise<number> {
    const time = page.evaluate(
      ({ list, expected }) =>
        new Promise<number>((done) => {
          const listCards = new Function(`return (${list})()`) as () => string;
          let start = 0;
          document.addEventListener('input', (event) => (start = event.timeStamp), { capture: true, once: true });
          const observer = new MutationObserver(() => {
            if (!start || listCards() !== expected) return;
            observer.disconnect();
            // The browser draws after the callback of the frame, so the next task is after the picture.
            requestAnimationFrame(() => setTimeout(() => done(performance.now() - start)));
          });
          observer.observe(document.body, { childList: true, subtree: true });
        }),
      { list: String(listCards), expected },
    );
    await field(page).selectText();
    if (query) await page.keyboard.insertText(query);
    else await page.keyboard.press('Backspace');
    return time;
  }
});

/**
 * Runs in the page. The same kind of work as a change of the results: it creates elements with text and computes their
 * places. Returns the best time in milliseconds.
 */
function referenceWork(): number {
  const times = Array.from({ length: 5 }, () => {
    const start = performance.now();
    const box = document.createElement('div');
    for (let i = 0; i < 1500; i++) {
      const item = document.createElement('p');
      item.textContent = `Text number ${i} for a line that is longer than its box and breaks. `.repeat(3);
      box.append(item);
    }
    box.style.width = '300px';
    document.body.append(box);
    box.getBoundingClientRect();
    const time = performance.now() - start;
    box.remove();
    return time;
  });
  return Math.min(...times);
}

/** Runs in the page. */
function listCards(): string {
  return Array.from(document.querySelectorAll('article a'), (link) => link.getAttribute('href')).join('\n');
}

test('Limits: a query from an address or from the clipboard is cut at 200 characters', async ({ page }) => {
  const long = 'table '.repeat(40);
  await page.goto(`./?q=${encodeURIComponent(long)}`);
  await expect(field(page)).toHaveValue(long.slice(0, 200));
  await expect(results(page)).not.toHaveText('0 results');
  await expect.poll(() => new URL(page.url()).searchParams.get('q')).toBe(long.slice(0, 200));

  await field(page).fill('');
  await field(page).focus();
  await page.keyboard.insertText('z'.repeat(300));
  await expect(field(page)).toHaveValue('z'.repeat(200));
});

test('Privacy: no page sets a cookie or makes a request to another host, and the query stays in the browser', async ({
  page,
  context,
  baseURL,
}) => {
  const origin = new URL(baseURL!).origin;
  const requests: string[] = [];
  const setCookies: string[] = [];
  context.on('request', (request) => requests.push(`${request.method()} ${request.url()} ${request.postData() ?? ''}`));
  context.on('response', async (response) => {
    if (await response.headerValue('set-cookie')) setCookies.push(response.url());
  });

  // The catalog: a search with results, a filter, a piece of a full text, and a search without results
  await page.goto('./');
  await expect(results(page)).toHaveText('13 results');
  for (const query of ['cardinality', 'secretquery']) {
    await field(page).fill(query);
    await expect(results(page)).toHaveText(query === 'cardinality' ? '1 result' : '0 results');
    if (query === 'cardinality') await expect(page.getByText('In the text:')).toBeVisible();
    await expect(page).toHaveURL(new RegExp(`q=${query}$`));
  }
  await page.waitForLoadState('networkidle');
  expect(requests.filter((request) => /cardinality|secretquery/.test(request))).toEqual([]);
  await page.getByRole('button', { name: 'Clear search and filters' }).click();
  await page.getByRole('checkbox', { name: /^Skills/ }).check();

  // Each artifact page, and the 404 page
  const { artifacts } = (await (await page.request.get('data/catalog.json')).json()) as Catalog;
  for (const path of [...artifacts.map((artifact) => `${artifact.path}/`), 'unknown']) {
    await page.goto(path);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await page.waitForLoadState('networkidle');
  }

  expect(requests.length).toBeGreaterThan(artifacts.length * 2);
  expect(requests.filter((request) => new URL(request.split(' ')[1]).origin !== origin)).toEqual([]);
  expect(setCookies).toEqual([]);
  expect(await context.cookies()).toEqual([]);
  expect(await page.evaluate(() => [document.cookie, localStorage.length, sessionStorage.length])).toEqual(['', 0, 0]);
});

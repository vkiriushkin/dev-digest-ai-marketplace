import assert from 'node:assert/strict';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { request, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test, type TestContext } from 'node:test';
import { build, createServer, type InlineConfig } from 'vite';
import { createSiteServer } from '../scripts/serve.mjs';
import type { ArtifactSummary } from '../src/shared/types.ts';
import { artifactHtml, artifactPages, catalogData, contentSecurityPolicy, pageTitles } from './plugins.ts';

const SAMPLE = join(import.meta.dirname, '../fixtures/marketplace');
const BASE = '/dev-digest-ai-marketplace/';
const MANIFEST = 'plugins/simple-skill/.claude-plugin/plugin.json';
const page = (body: string) =>
  `<!doctype html><html><head><meta charset="utf-8"><title></title></head><body>${body}</body></html>`;

/** A small site with a copy of the sample marketplace. */
function createSite(t: TestContext, pages = ['404.html', 'artifact.html']) {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'site-')));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  for (const name of pages) writeFileSync(join(root, name), page(name));
  const marketplace = join(root, 'marketplace');
  cpSync(SAMPLE, marketplace, { recursive: true });
  const catalog = { root: marketplace, files: new Map<string, string>() };
  const config: InlineConfig = {
    configFile: false,
    logLevel: 'silent',
    root,
    base: BASE,
    appType: 'mpa',
    input: pages.map((name) => join(root, name)),
    plugins: [catalogData(catalog), pageTitles(), artifactPages(catalog), contentSecurityPolicy()],
  };
  return { root, marketplace, config, out: (file: string) => join(root, 'dist', file) };
}

const artifact: ArtifactSummary = { path: 'plugins/a', type: 'plugin', name: 'a', plugin: 'a', keywords: [] };

test('AC-12: a page gets its own title and description, and special characters are escaped', () => {
  const html = artifactHtml(page(''), { ...artifact, name: '<b>', description: 'a "b" & </head> $& <i>' });
  assert.match(html, /<title>&lt;b&gt; \(plugin\) · dev-digest-ai-marketplace<\/title>/);
  assert.match(html, /<meta name="description" content="a &quot;b&quot; &amp; &lt;\/head&gt; \$&amp; &lt;i&gt;">/);
});

test('AC-12: a page without a description gets no description tag', () => {
  assert.doesNotMatch(artifactHtml(page(''), artifact), /name="description"/);
});

test('AC-12: an HTML file without a title is an error', () => {
  assert.throws(() => artifactHtml('<html></html>', artifact), /needs a <title>/);
});

test('AC-12: the build writes one page for each artifact and removes the template', async (t) => {
  const { config, out } = createSite(t);
  await build(config);
  const { artifacts } = JSON.parse(readFileSync(out('data/catalog.json'), 'utf8'));
  assert.equal(artifacts.length, 13);
  for (const { path } of artifacts) {
    assert.match(readFileSync(out(`${path}/index.html`), 'utf8'), /artifact\.html/, path);
    assert.ok(existsSync(out(`data/${path}.json`)), path);
  }
  assert.match(
    readFileSync(out('plugins/complete-tools/skills/table-design/index.html'), 'utf8'),
    /<title>table-design \(skill\) · /,
  );
  assert.match(readFileSync(out('404.html'), 'utf8'), /<title>Not found · /);
  assert.ok(existsSync(out('data/words.txt')));
  assert.ok(!existsSync(out('artifact.html')));
});

test('AC-12: the build works before there is an artifact page', async (t) => {
  const { config, out } = createSite(t, ['404.html']);
  await build(config);
  assert.ok(existsSync(out('404.html')));
  assert.ok(!existsSync(out('plugins')));
});

test('AC-12: each built page has the content security policy before all scripts and styles', async (t) => {
  const { config, out } = createSite(t);
  await build(config);
  for (const file of ['404.html', 'plugins/simple-skill/index.html']) {
    const html = readFileSync(out(file), 'utf8');
    const head = html.slice(html.indexOf('<head>') + 6).trimStart();
    assert.ok(head.startsWith('<meta http-equiv="Content-Security-Policy"'), file);
    const content = head.match(/content="([^"]*)"/)?.[1].replaceAll('&#39;', "'");
    assert.equal(
      content,
      "default-src 'none'; script-src 'self'; style-src 'self'; font-src 'self'; img-src 'self'; " +
        "connect-src 'self'; base-uri 'none'; form-action 'none'",
    );
  }
});

test('AC-3: an error of buildIndex stops the build, and the last build stays', async (t) => {
  const { config, marketplace, out } = createSite(t);
  await build(config);
  writeFileSync(join(marketplace, MANIFEST), '{ broken');
  await assert.rejects(build(config), new RegExp(MANIFEST.replaceAll('.', '\\.')));
  assert.ok(existsSync(out('data/catalog.json')));
});

test('AC-12: the development server has the same addresses as the published site', async (t) => {
  const { config } = createSite(t);
  const server = await createServer({ ...config, server: { port: 0, ws: false } });
  t.after(() => server.close());
  await server.listen();
  const get = client(server.httpServer as Server);

  const direct = await get('plugins/complete-tools/hooks/');
  assert.equal(direct.status, 200);
  assert.match(direct.body, /<title>complete-tools hooks · /);
  assert.match(direct.body, /artifact\.html<\/body>/);

  const noSlash = await get('plugins/simple-skill?a=1');
  assert.equal(noSlash.status, 301);
  assert.equal(noSlash.headers.location, `${BASE}plugins/simple-skill/?a=1`);

  const data = await get('data/plugins/simple-skill.json');
  assert.equal(data.status, 200);
  assert.match(String(data.headers['content-type']), /^application\/json/);
  assert.equal(JSON.parse(data.body).name, 'simple-skill');

  for (const path of ['plugins/unknown/', 'unknown', 'artifact.html', 'data/unknown.json', '%E0%A4%A', '']) {
    const unknown = await get(path);
    assert.equal(unknown.status, 404, path);
    assert.match(unknown.body, /<title>Not found · .*404\.html<\/body>/s, path);
  }
});

test('AC-3: in development, a broken manifest shows its error, and a correct one reloads the page', async (t) => {
  const { config, marketplace } = createSite(t);
  const server = await createServer({ ...config, server: { port: 0 } });
  t.after(() => server.close());
  await server.listen();
  const get = client(server.httpServer as Server);
  const { port } = server.httpServer?.address() as AddressInfo;
  const open = () => {
    const socket = new WebSocket(`ws://localhost:${port}${BASE}?token=${server.config.webSocketToken}`, 'vite-hmr');
    t.after(() => socket.close());
    const messages: { type: string; err?: { message: string } }[] = [];
    socket.addEventListener('message', ({ data }) => messages.push(JSON.parse(data)));
    return async (type: string) => {
      for (const end = Date.now() + 10_000; Date.now() < end; await new Promise((done) => setTimeout(done, 20))) {
        const index = messages.findIndex((message) => message.type === type);
        if (index >= 0) return messages.splice(index, 1)[0];
      }
      throw new Error(`no message "${type}"`);
    };
  };

  const message = open();
  await message('connected');
  // The watcher starts in the background. On Linux, it misses a change that comes before it knows the file.
  const watched = () => server.watcher.getWatched()[join(marketplace, 'plugins/simple-skill/.claude-plugin')] ?? [];
  for (const end = Date.now() + 10_000; !watched().includes('plugin.json'); ) {
    assert.ok(Date.now() < end, 'the server watches the manifest');
    await new Promise((done) => setTimeout(done, 20));
  }
  const text = readFileSync(join(marketplace, MANIFEST), 'utf8');
  writeFileSync(join(marketplace, MANIFEST), '{ broken');
  assert.match((await message('error')).err?.message ?? '', /simple-skill\/\.claude-plugin\/plugin\.json/);
  assert.equal((await get('plugins/simple-skill/')).status, 200, 'the server keeps the last good data');
  assert.ok(await open()('error'), 'a page that opens later shows the error too');

  writeFileSync(join(marketplace, MANIFEST), text.replace('"version"', '"keywords": ["new-word"], "version"'));
  await message('full-reload');
  assert.match((await get('data/catalog.json')).body, /new-word/);
});

test('AC-12: the preview server works like GitHub Pages', async (t) => {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'serve-')));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  mkdirSync(join(root, 'site/plugins/a'), { recursive: true });
  writeFileSync(join(root, 'site/404.html'), 'not found page');
  writeFileSync(join(root, 'site/plugins/a/index.html'), 'page a');
  writeFileSync(join(root, 'secret.txt'), 'secret');
  symlinkSync(join(root, 'secret.txt'), join(root, 'site/link.txt'));
  const server = createSiteServer(join(root, 'site'));
  t.after(() => server.close());
  await new Promise<void>((done) => server.listen(0, 'localhost', done));
  const get = client(server);

  const direct = await get('plugins/a/');
  assert.equal(direct.status, 200);
  assert.equal(direct.body, 'page a');
  assert.equal(direct.headers['cache-control'], 'max-age=600');
  assert.equal((await get('plugins/a/', { 'Accept-Encoding': 'gzip' })).headers['content-encoding'], 'gzip');

  const noSlash = await get('plugins/a?b=1?2');
  assert.equal(noSlash.status, 301);
  assert.equal(noSlash.headers.location, `${BASE}plugins/a/?b=1?2`);

  for (const path of ['plugins/b/', 'plugins/', '', 'link.txt']) {
    const unknown = await get(path);
    assert.equal(unknown.status, 404, path);
    assert.equal(unknown.body, 'not found page', path);
  }
  for (const path of ['../secret.txt', '%2e%2e/secret.txt', '..%5csecret.txt', '%00', '%E0%A4%A']) {
    assert.equal((await get(path)).status, 400, path);
  }
  assert.equal((await get('/other/')).status, 404);
});

/** `fetch` corrects addresses and follows redirects, so use a plain request. */
function client(server: Server) {
  return (path: string, headers: Record<string, string> = {}) =>
    new Promise<{ status?: number; headers: Record<string, unknown>; body: string }>((resolve, reject) => {
      const { port } = server.address() as AddressInfo;
      request({ host: 'localhost', port, path: path.startsWith('/') ? path : BASE + path, headers }, (res) => {
        let body = '';
        res.setEncoding('utf8').on('data', (part) => (body += part));
        res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body }));
      })
        .on('error', reject)
        .end();
    });
}

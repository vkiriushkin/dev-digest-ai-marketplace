#!/usr/bin/env node
// @ts-check
// Serves a build of the site the same way as GitHub Pages. Only for a look at the build and for the browser tests.
//
// Usage: node scripts/serve.mjs <folder>
//   PORT  another port (default: 4173)
import { existsSync, readFileSync, realpathSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';

const BASE = '/dev-digest-ai-marketplace/';

/** @type {Record<string, string>} */
const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2',
};

/** @param {string} folder */
export function createSiteServer(folder) {
  const root = realpathSync(folder);

  /** The file for a path, or undefined. @param {string} path */
  const find = (path) => {
    // GitHub Pages also finds `about.html` for `/about`.
    for (const name of path.endsWith('/') ? [`${path}index.html`] : [path, `${path}.html`]) {
      const file = join(root, name);
      if (!existsSync(file)) continue;
      const real = realpathSync(file); // a link can go out of the folder
      if (real.startsWith(root + sep) && statSync(real).isFile()) return real;
    }
  };

  return createServer((req, res) => {
    /** @param {number} status @param {Record<string, string>} headers @param {string | Buffer} [body] */
    const send = (status, headers, body = '') => {
      res.writeHead(status, { 'Cache-Control': 'max-age=600', 'X-Content-Type-Options': 'nosniff', ...headers });
      res.end(req.method === 'HEAD' ? undefined : body);
    };
    /** @param {number} status @param {string} file */
    const sendFile = (status, file) => {
      const type = TYPES[extname(file)] ?? 'application/octet-stream';
      const text = readFileSync(file);
      const gzip = !type.startsWith('font/') && /\bgzip\b/.test(String(req.headers['accept-encoding'] ?? ''));
      send(
        status,
        { 'Content-Type': type, Vary: 'Accept-Encoding', ...(gzip && { 'Content-Encoding': 'gzip' }) },
        gzip ? gzipSync(text) : text,
      );
    };

    if (req.method !== 'GET' && req.method !== 'HEAD') return send(405, { Allow: 'GET, HEAD' });
    const [address, query] = (req.url ?? '/').split(/\?(.*)/s);
    if (!address.startsWith(BASE)) {
      return send(404, { 'Content-Type': TYPES['.txt'] }, `The site is under ${BASE}\n`);
    }
    let path;
    try {
      path = decodeURIComponent(address.slice(BASE.length));
    } catch {
      return send(400, {});
    }
    if (path.includes('\0') || path.split(/[/\\]/).includes('..')) return send(400, {});

    const file = find(path === '' ? '/' : path);
    if (file) return sendFile(200, file);
    if (!path.endsWith('/') && find(`${path}/`)) {
      return send(301, { Location: `${address}/${query === undefined ? '' : `?${query}`}` });
    }
    const notFound = find('404.html');
    if (notFound) return sendFile(404, notFound);
    send(404, { 'Content-Type': TYPES['.txt'] }, 'Not found\n');
  });
}

function main() {
  const folder = process.argv[2];
  const port = Number(process.env.PORT ?? 4173);
  if (!folder) {
    console.error('Usage: node scripts/serve.mjs <folder>');
    process.exit(2);
  }
  if (!existsSync(folder)) {
    console.error(`✘ ${folder} does not exist. Build the site first.`);
    process.exit(1);
  }
  createSiteServer(resolve(folder))
    .on('error', (error) => {
      console.error(`✘ ${error.message}`);
      process.exit(1);
    })
    .listen(port, 'localhost', () => console.log(`http://localhost:${port}${BASE}`));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main();

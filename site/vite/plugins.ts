import { existsSync, readFileSync } from 'node:fs';
import type { ServerResponse } from 'node:http';
import { join, sep } from 'node:path';
import type { ErrorPayload, Plugin, ViteDevServer } from 'vite';
import { buildIndex } from '../../scripts/build-index.mjs';
import { strings } from '../src/shared/strings.ts';
import type { ArtifactSummary, Catalog } from '../src/shared/types.ts';

/** The data of one marketplace. `catalogData` fills `files`, and `artifactPages` reads it. */
export interface CatalogSource {
  /** The folder with `.claude-plugin/marketplace.json`. */
  root: string;
  /** File name → text, from `buildIndex`. */
  files: Map<string, string>;
}

/** Makes the catalog data: files in a build, answers from memory in development. */
export function catalogData(source: CatalogSource): Plugin[] {
  return [
    {
      name: 'catalog-data:build',
      apply: 'build',
      buildStart() {
        source.files = buildIndex(source.root);
        for (const [fileName, text] of source.files) this.emitFile({ type: 'asset', fileName, source: text });
      },
    },
    {
      name: 'catalog-data:serve',
      apply: 'serve',
      configureServer(server) {
        let error: ErrorPayload | undefined;
        const update = () => {
          try {
            source.files = buildIndex(source.root);
            error = undefined;
          } catch (cause) {
            // The pages keep the last good data, under the message.
            const message = cause instanceof Error ? cause.message : String(cause);
            error = { type: 'error', err: { message, stack: '', plugin: 'catalog-data' } };
            server.config.logger.error(`The catalog data is not updated:\n${message}`, { timestamp: true });
          }
        };
        update();
        // A page that opens later must show the error too.
        server.ws.on('vite:client:connect', (_data, client) => {
          if (error) client.send(error);
        });

        const manifest = join(source.root, '.claude-plugin/marketplace.json');
        const plugins = join(source.root, 'plugins');
        let timer: NodeJS.Timeout | undefined;
        server.watcher.add([manifest, plugins]);
        server.watcher.on('all', (_event, file) => {
          if (file !== manifest && file !== plugins && !file.startsWith(plugins + sep)) return;
          // One save or one `git checkout` can change many files.
          clearTimeout(timer);
          timer = setTimeout(() => {
            update();
            // Without an open page, Vite would keep the message for the next one.
            if (server.ws.clients.size) server.ws.send(error ?? { type: 'full-reload' });
          }, 100);
        });

        return () => {
          server.middlewares.use((req, res, next) => {
            const file = pathOf(req.url).slice(1);
            const text = source.files.get(file);
            if (text === undefined) return next();
            const type = file.endsWith('.json') ? 'application/json' : 'text/plain';
            res.setHeader('Content-Type', `${type}; charset=utf-8`);
            res.end(text);
          });
        };
      },
    },
  ];
}

/** The HTML files have an empty title. The texts are in `strings.ts`. */
export function pageTitles(): Plugin {
  const heads = new Map([
    ['/index.html', strings.pages.catalog],
    ['/404.html', strings.pages.notFound],
  ]);
  return {
    name: 'page-titles',
    transformIndexHtml(html, { path }) {
      const head = heads.get(path);
      return head && setHead(html, head);
    },
  };
}

/** One HTML file for each artifact, as a copy of `artifact.html` with its own title and description. */
export function artifactPages(source: CatalogSource): Plugin[] {
  return [
    {
      name: 'artifact-pages:build',
      apply: 'build',
      // Vite adds the HTML files to the bundle in its own `generateBundle`, so this one must run later.
      enforce: 'post',
      generateBundle(_options, bundle) {
        const template = bundle['artifact.html'];
        if (template?.type !== 'asset') return;
        for (const artifact of artifactsOf(source)) {
          this.emitFile({
            type: 'asset',
            fileName: `${artifact.path}/index.html`,
            source: artifactHtml(String(template.source), artifact),
          });
        }
        delete bundle['artifact.html'];
      },
    },
    {
      name: 'artifact-pages:serve',
      apply: 'serve',
      configureServer(server) {
        return () => {
          server.middlewares.use((req, res, next) => {
            const path = pathOf(req.url);
            const { root, base } = server.config;
            const hasTemplate = existsSync(join(root, 'artifact.html'));
            const artifact = hasTemplate
              ? artifactsOf(source).find((item) => path === `/${item.path}/` || path === `/${item.path}`)
              : undefined;
            if (artifact && !path.endsWith('/')) {
              const query = req.url?.match(/\?.*/)?.[0] ?? '';
              res.writeHead(301, { Location: `${base}${artifact.path}/${query}` }).end();
            } else if (artifact) {
              sendPage(server, res, 'artifact.html', 200, (html) => artifactHtml(html, artifact)).catch(next);
            } else if (/^\/[^/]+\.html$/.test(path) && path !== '/artifact.html' && existsSync(join(root, path))) {
              next(); // Vite serves the other pages.
            } else {
              sendPage(server, res, '404.html', 404).catch(next);
            }
          });
        };
      },
    },
  ];
}

/**
 * A second lock for the published site: also after a mistake in the code, a page cannot run foreign code or call
 * another host. Not in development, because the Vite client needs inline scripts.
 */
export function contentSecurityPolicy(): Plugin {
  const self = ['script', 'style', 'font', 'img', 'connect'].map((kind) => `${kind}-src 'self'`);
  const content = ["default-src 'none'", ...self, "base-uri 'none'", "form-action 'none'"].join('; ');
  return {
    name: 'content-security-policy',
    apply: 'build',
    transformIndexHtml: {
      order: 'post',
      // At the start of the head, because it covers only what comes after it.
      handler: () => [
        { tag: 'meta', attrs: { 'http-equiv': 'Content-Security-Policy', content }, injectTo: 'head-prepend' },
      ],
    },
  };
}

/** Exported for the tests. */
export function artifactHtml(template: string, { name, type, description }: ArtifactSummary): string {
  return setHead(template, { title: strings.pages.artifactTitle(name, type), description });
}

function setHead(html: string, { title, description }: { title: string; description?: string }): string {
  const tag = /<title>[^<]*<\/title>/;
  if (!tag.test(html)) throw new Error('The HTML file needs a <title> element');
  const meta = description ? `\n    <meta name="description" content="${escapeHtml(description)}">` : '';
  // A function, because "$&" in a text has a meaning for `replace`.
  return html.replace(tag, () => `<title>${escapeHtml(title)}</title>${meta}`);
}

const ENTITIES: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' };
const escapeHtml = (text: string) => text.replace(/[&<>"]/g, (character) => ENTITIES[character]);

function artifactsOf({ files }: CatalogSource): ArtifactSummary[] {
  const catalog = files.get('data/catalog.json');
  return catalog ? (JSON.parse(catalog) as Catalog).artifacts : [];
}

/** Without the query. A broken address gives an address that no page has. */
function pathOf(url = '/'): string {
  try {
    return decodeURIComponent(url.replace(/[?#].*/, ''));
  } catch {
    return '';
  }
}

async function sendPage(
  server: ViteDevServer,
  res: ServerResponse,
  file: string,
  status: number,
  change = (html: string) => html,
) {
  const html = await server.transformIndexHtml(`/${file}`, readFileSync(join(server.config.root, file), 'utf8'));
  res.writeHead(status, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-cache' });
  res.end(change(html));
}

#!/usr/bin/env node
// @ts-check
// Creates the data of the catalog site from the files of the marketplace.
// The shape of the data is in site/src/shared/types.ts. Run `npm ci --ignore-scripts` in site/ first.
//
// Usage: node scripts/build-index.mjs [--root <folder>] [--out <folder>]
//   --root  the marketplace to read (default: this repository)
//   --out   write the data files here (default: only print the number of artifacts)
import { existsSync, mkdirSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { checkFiles } from './check.mjs';
import { CatalogError, MANIFEST, fail, readJsonObject, readPlugin } from './read-plugin.mjs';

/**
 * @import {
 *   ArtifactDetail, ArtifactSummary, ArtifactType, Catalog, Facts, MarketplaceInfo, OtherPluginFact
 * } from '../site/src/shared/types.ts'
 * @import { Component, Json } from './read-plugin.mjs'
 */
/** @typedef {{ entry: Json, name: string, dir?: string, manifest: Json, path: string }} Plugin `dir` is missing for a plugin from another repository */

const CATALOG = '.claude-plugin/marketplace.json';
const REPOSITORY = 'vkiriushkin/dev-digest-ai-marketplace';

/** The part of the address for each type. @type {Record<Component['type'], string>} */
const FOLDERS = { skill: 'skills', command: 'commands', agent: 'agents', hooks: 'hooks', mcp: 'mcp' };
/** For the command line. @type {Record<ArtifactType, string>} */
const LABELS = {
  plugin: 'plugins',
  skill: 'skills',
  command: 'commands',
  agent: 'agents',
  hooks: 'hooks',
  mcp: 'MCP servers',
};

// Claude Code also reads these fields in a marketplace entry. Here, they have only one place.
const ONLY_IN_MANIFEST = [
  ...['skills', 'commands', 'agents', 'hooks', 'mcpServers', 'lspServers', 'outputStyles', 'workflows', 'themes'],
  ...['monitors', 'experimental', 'channels', 'userConfig', 'dependencies'],
];

/**
 * Reads the marketplace and returns its data files: file name → text. It writes nothing.
 * @param {string} root The folder with `.claude-plugin/marketplace.json`
 * @returns {Map<string, string>}
 */
export function buildIndex(root) {
  const { marketplace, plugins } = readMarketplace(root);
  /** @type {MarketplaceInfo} */
  const info = { schema: 1, marketplace, repository: REPOSITORY };
  /** @type {ArtifactDetail[]} */
  const details = plugins.flatMap((plugin) => {
    try {
      return pluginArtifacts(root, info, plugin, plugins);
    } catch (error) {
      if (error instanceof CatalogError) throw error;
      const message = error instanceof Error ? error.message : String(error);
      throw new CatalogError(`${plugin.dir ?? CATALOG}: cannot read the plugin: ${message}`, { cause: error });
    }
  });

  /** @type {Map<string, ArtifactDetail>} */
  const byPath = new Map();
  for (const detail of details) {
    const other = byPath.get(detail.path);
    if (other) {
      const both = [other, detail].map(({ name, source }) => `"${name}" (${source})`).join(' and ');
      fail(detail.path, `two artifacts have this address: ${both}. Rename one of them`);
    }
    byPath.set(detail.path, detail);
  }

  /** @type {Catalog} */
  const catalog = { ...info, artifacts: details.map(summary) };
  return new Map([
    ['data/catalog.json', JSON.stringify(catalog)],
    ['data/words.txt', wordList(details.map((detail) => detail.fullText))],
    ...details.map((detail) => /** @type {const} */ ([`data/${detail.path}.json`, JSON.stringify(detail)])),
  ]);
}

/** @param {string} root @returns {{ marketplace: string, plugins: Plugin[] }} */
function readMarketplace(root) {
  if (!existsSync(join(root, CATALOG))) fail(CATALOG, `does not exist in ${root}`);
  const catalog = readJsonObject(join(root, CATALOG), CATALOG);
  if (typeof catalog.name !== 'string' || !catalog.name) fail(CATALOG, 'needs "name"');
  if (!Array.isArray(catalog.plugins) || catalog.plugins.some((entry) => typeof entry?.name !== 'string')) {
    fail(CATALOG, '"plugins" must be a list, and each plugin needs "name"');
  }

  // checkFiles stops on broken JSON without a file path, so read each manifest before it.
  /** @type {Map<string, Json>} */
  const manifests = new Map();
  const folder = join(root, 'plugins');
  for (const name of existsSync(folder) ? readdirSync(folder) : []) {
    const file = `plugins/${name}/${MANIFEST}`;
    if (!existsSync(join(root, file))) continue;
    const manifest = readJsonObject(join(root, file), file);
    if (!isDependencyList(manifest.dependencies)) fail(file, '"dependencies" must be a list of plugin names');
    manifests.set(name, manifest);
  }
  const errors = checkFiles(root);
  if (errors.length) throw new CatalogError(errors.join('\n'));

  const plugins = catalog.plugins.map((/** @type {Json} */ entry) => {
    const { name } = entry;
    const wrong = ONLY_IN_MANIFEST.filter((field) => field in entry);
    if (wrong.length) fail(CATALOG, `"${name}" has ${wrong.map((f) => `"${f}"`).join(', ')}: put them in plugin.json`);
    const local = typeof entry.source === 'string';
    return {
      entry,
      name,
      dir: local ? `plugins/${name}` : undefined,
      manifest: (local && manifests.get(name)) || {},
      path: `plugins/${address(name, CATALOG)}`,
    };
  });
  return { marketplace: catalog.name, plugins };
}

/** @param {unknown} value */
const isDependencyList = (value) =>
  value === undefined ||
  (Array.isArray(value) && value.every((item) => typeof item === 'string' || typeof item?.name === 'string'));

/**
 * The plugin and its components.
 * @param {string} root @param {MarketplaceInfo} info @param {Plugin} plugin @param {Plugin[]} plugins
 * @returns {ArtifactDetail[]}
 */
function pluginArtifacts(root, info, plugin, plugins) {
  const { entry, name, dir, manifest, path } = plugin;
  const { readme, components, facts } = dir ? readPlugin(root, dir, name) : externalPlugin(entry);
  const label = dir ? `${dir}/${MANIFEST}` : CATALOG;
  const category = optionalText(entry.category, 'category');
  const shared = {
    plugin: name,
    keywords: [...new Set([...texts(manifest.keywords, 'keywords', label), ...texts(entry.tags, 'tags', CATALOG)])],
    ...(category && { category }),
  };
  const links = components.map((component) => ({
    path: componentPath(path, component, `${dir}/${component.file}`),
    type: component.type,
    name: component.name,
  }));
  const rest = {
    facts: { ...facts, otherPlugins: otherPlugins(plugin, plugins) },
    pluginPath: path,
    components: links,
  };
  const description = optionalText(entry.description, 'description') ?? optionalText(manifest.description, 'description');
  return [
    {
      ...info,
      path,
      type: 'plugin',
      name,
      ...(description && { description }),
      ...shared,
      source: dir ? sourceLink('tree', dir) : sourceLink('blob', CATALOG),
      fullText: readme,
      format: 'markdown',
      ...rest,
    },
    ...components.map(({ description, file, fullText, format }, i) => ({
      ...info,
      ...links[i],
      ...(description && { description }),
      ...shared,
      source: sourceLink('blob', `${dir}/${file}`),
      fullText,
      format,
      ...rest,
    })),
  ];
}

/** Its files are not here, so the page must not say "None" for everything.
 * @param {Json} entry @returns {ReturnType<typeof readPlugin>}
 */
function externalPlugin(entry) {
  /** @type {Omit<Facts, 'otherPlugins'>} */
  const facts = {
    hooks: [],
    mcpServers: [],
    agentTools: [],
    agentModels: [],
    skillStart: [],
    scripts: [],
    otherParts: [{ kind: 'external-source', name: JSON.stringify(entry.source) }],
  };
  return { readme: '', components: [], facts };
}

/** All plugins that the install adds: direct dependencies first. @param {Plugin} plugin @param {Plugin[]} plugins */
function otherPlugins(plugin, plugins) {
  const known = new Map(plugins.map((item) => [item.name, item]));
  const queue = [plugin];
  /** @type {Set<Plugin>} */
  const seen = new Set(queue);
  for (const current of queue) {
    for (const item of current.manifest.dependencies ?? []) {
      const name = typeof item === 'string' ? item : item.name;
      const found = known.get(name) ?? fail(`${current.dir}/${MANIFEST}`, `the dependency "${name}" is unknown`);
      if (seen.has(found)) continue;
      seen.add(found);
      queue.push(found); // the loop also visits items that are added here
    }
  }
  return queue.slice(1).map(({ name, path }) => /** @type {OtherPluginFact} */ ({ name, path }));
}

/** @param {ArtifactDetail} detail @returns {ArtifactSummary} */
function summary({ path, type, name, plugin, description, keywords, category }) {
  return { path, type, name, plugin, description, keywords, category };
}

/** @param {string} pluginPath @param {Component} component @param {string} file */
function componentPath(pluginPath, { type, name }, file) {
  const folder = `${pluginPath}/${FOLDERS[type]}`;
  return type === 'hooks' ? folder : `${folder}/${address(name, file)}`;
}

/** One part of an address. @param {string} name @param {string} file */
function address(name, file) {
  const part = name.toLowerCase().replace(/[^a-z0-9._-]/g, '-');
  // "." and ".." would leave the folder of the plugin.
  if (!/[a-z0-9]/.test(part)) fail(file, `the name "${name}" needs a letter from a to z or a digit`);
  return part;
}

/** @param {'blob' | 'tree'} kind @param {string} path */
const sourceLink = (kind, path) =>
  `https://github.com/${REPOSITORY}/${kind}/main/${path.split('/').map(encodeURIComponent).join('/')}`;

/** @param {unknown} value @param {string} field @returns {string | undefined} */
function optionalText(value, field) {
  if (value === undefined || value === '') return undefined;
  return typeof value === 'string' ? value : fail(CATALOG, `"${field}" must be a text`);
}

/** @param {unknown} value @param {string} field @param {string} label @returns {string[]} */
function texts(value, field, label) {
  if (value === undefined) return [];
  if (Array.isArray(value) && value.every((item) => typeof item === 'string')) return value;
  return fail(label, `"${field}" must be a list of words`);
}

/** The format is in site/src/shared/types.ts. @param {string[]} fullTexts */
function wordList(fullTexts) {
  /** @type {Map<string, number[]>} */
  const words = new Map();
  fullTexts.forEach((text, number) => {
    for (const word of new Set(text.toLowerCase().match(/[\p{L}\p{N}]+/gu))) {
      const numbers = words.get(word);
      if (numbers) numbers.push(number);
      else words.set(word, [number]);
    }
  });
  return [...words.keys()]
    .sort()
    .map((word) => `${word} ${words.get(word)?.join(' ')}\n`)
    .join('');
}

/** @param {Map<string, string>} files */
function countByType(files) {
  /** @type {Catalog} */
  const { artifacts } = JSON.parse(files.get('data/catalog.json') ?? '');
  const lines = Object.entries(LABELS)
    .map(([type, label]) => ({ label, count: artifacts.filter((artifact) => artifact.type === type).length }))
    .filter(({ count }) => count)
    .map(({ label, count }) => `  ${label}: ${count}`);
  return [`${artifacts.length} artifacts`, ...lines].join('\n');
}

function main() {
  let options;
  try {
    options = parseArgs({ options: { root: { type: 'string' }, out: { type: 'string' } } }).values;
  } catch (error) {
    console.error(/** @type {Error} */ (error).message);
    console.error('Usage: node scripts/build-index.mjs [--root <folder>] [--out <folder>]');
    process.exit(2);
  }
  const { root = dirname(dirname(fileURLToPath(import.meta.url))), out } = options;
  try {
    const files = buildIndex(resolve(root));
    if (out) {
      for (const [file, text] of files) {
        const path = join(out, file);
        mkdirSync(dirname(path), { recursive: true });
        writeFileSync(path, text);
      }
    }
    console.log(countByType(files));
  } catch (error) {
    console.error(`✘ ${error instanceof CatalogError ? error.message : /** @type {Error} */ (error).stack}`);
    process.exit(1);
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main();

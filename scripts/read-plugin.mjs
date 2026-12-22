// @ts-check
// Reads one plugin folder: its components, and what the plugin does on the user's machine.
// The rules come from https://code.claude.com/docs/en/plugins/manifest-reference.
//
// Everything is strict. What this script cannot read is an error with the file path, because visitors of the
// catalog use these facts to decide if they trust a plugin. Text from a plugin is data and is never run.
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { createRequire } from 'node:module';
import { basename, extname, join, posix, relative, sep } from 'node:path';

/** @import { ArtifactType, Facts, HookFact, HookKind, McpServerFact, OtherPartFact } from '../site/src/shared/types.ts' */
/** @typedef {Record<string, any>} Json A JSON or YAML object from a file */
/**
 * @typedef {object} Component
 * @property {Exclude<ArtifactType, 'plugin'>} type
 * @property {string} name
 * @property {string} [description]
 * @property {string} file The source file, relative to the plugin folder
 * @property {string} fullText
 * @property {'markdown' | 'json'} format
 */
/** @typedef {{ dir: string, path: string, files: Set<string>, manifest: Json }} Plugin `dir` is for messages, `path` for reading */

/** @type {{ parse(text: string): unknown }} */
const yaml = createRequire(new URL('../site/package.json', import.meta.url))('yaml');

export const MANIFEST = '.claude-plugin/plugin.json';
const HOOKS = 'hooks/hooks.json';
const LOCKFILES = ['bun.lock', 'npm-shrinkwrap.json', 'package-lock.json'];
const SCRIPT = /\.(sh|js|mjs|cjs|ts|py|rb|pl|ps1|bat|cmd)$/i;
const BUNDLE = /\.(mcpb|dxt)$/i;
const SKIPPED_FOLDERS = new Set(['node_modules', '.git']);

// Fields that the code below reads, and fields that change nothing on the user's machine.
// Every other field is shown to the visitor by its name.
const KNOWN_FIELDS = new Set([
  ...['skills', 'commands', 'agents', 'hooks', 'mcpServers', 'lspServers', 'outputStyles', 'workflows'],
  ...['themes', 'monitors', 'experimental', 'channels', 'userConfig', 'dependencies'],
  ...['$schema', 'name', 'displayName', 'version', 'description', 'author', 'homepage', 'repository', 'license'],
  ...['keywords', 'metadata', 'icon', 'documentationUrl', 'supportUrl', 'privacyPolicyUrl', 'termsOfServiceUrl'],
  ...['defaultEnabled', 'engines', 'types'],
]);
const KNOWN_EXPERIMENTAL_FIELDS = new Set(['themes', 'monitors', 'evals']);

/** An error in the files of the marketplace. The message starts with the file path. */
export class CatalogError extends Error {}

/** @param {string} file @param {string} message @returns {never} */
export function fail(file, message) {
  throw new CatalogError(`${file}: ${message}`);
}

/** @param {unknown} value @returns {value is Json} */
const isObject = (value) => typeof value === 'object' && value !== null && !Array.isArray(value);

/** @param {any} value @returns {any[]} */
const asList = (value) => (value === undefined ? [] : Array.isArray(value) ? value : [value]);

/** @param {string} path @param {string} label The path for the error message @returns {any} */
function readJson(path, label) {
  const text = readFileSync(path, 'utf8');
  try {
    return JSON.parse(text);
  } catch (error) {
    return fail(label, `is not valid JSON: ${/** @type {Error} */ (error).message}`);
  }
}

/** @param {string} path @param {string} label @returns {Json} */
export function readJsonObject(path, label) {
  const value = readJson(path, label);
  return isObject(value) ? value : fail(label, 'must be a JSON object');
}

/**
 * @param {string} root The marketplace folder
 * @param {string} dir The plugin folder, relative to `root`
 * @param {string} pluginName
 * @returns {{ readme: string, components: Component[], facts: Omit<Facts, 'otherPlugins'> }}
 */
export function readPlugin(root, dir, pluginName) {
  const path = join(root, dir);
  const files = listFiles(path, dir);
  const manifest = readJsonObject(join(path, MANIFEST), `${dir}/${MANIFEST}`);
  /** @type {Plugin} */
  const plugin = { dir, path, files, manifest };
  /** @type {Omit<Facts, 'otherPlugins'>} */
  const facts = {
    hooks: [],
    mcpServers: [],
    agentTools: [],
    agentModels: [],
    skillStart: [],
    scripts: [...files].filter((file) => isScript(plugin, file)),
    otherParts: [],
  };
  const components = [
    ...readSkills(plugin, pluginName, facts),
    ...readCommands(plugin, facts),
    ...readAgents(plugin, facts),
    ...readHooks(plugin, pluginName, facts),
    ...readMcpServers(plugin, facts),
  ];
  facts.otherParts.push(...readOtherParts(plugin));
  return { readme: readText(plugin, 'README.md'), components, facts };
}

// ---------- Files and paths

/** All files of the plugin, sorted. @param {string} path @param {string} dir @returns {Set<string>} */
function listFiles(path, dir) {
  /** @type {string[]} */
  const files = [];
  const visit = (/** @type {string} */ folder) => {
    for (const entry of readdirSync(folder, { withFileTypes: true })) {
      const full = join(folder, entry.name);
      const file = relative(path, full).split(sep).join('/');
      // A link can point outside the plugin, and the text of that file would become public.
      if (entry.isSymbolicLink()) fail(`${dir}/${file}`, 'is a symbolic link. Use a real file');
      if (entry.isFile()) files.push(file);
      else if (entry.isDirectory() && !SKIPPED_FOLDERS.has(entry.name)) visit(full);
    }
  };
  visit(path);
  return new Set(files.sort());
}

/** @param {Plugin} plugin @param {string} file */
const readText = (plugin, file) => readFileSync(join(plugin.path, file), 'utf8').replace(/^\uFEFF/, '');

/** @param {Plugin} plugin @param {string} file */
function isScript(plugin, file) {
  const path = join(plugin.path, file);
  return SCRIPT.test(file) || (statSync(path).mode & 0o111) !== 0 || readFileSync(path).subarray(0, 2).toString() === '#!';
}

/** @param {Plugin} plugin @param {string} folder @param {string} extension */
const filesIn = (plugin, folder, extension) =>
  [...plugin.files].filter((file) => (folder === '.' || file.startsWith(`${folder}/`)) && file.endsWith(extension));

/**
 * Checks a path from the manifest and returns it relative to the plugin folder.
 * @param {Plugin} plugin @param {string} field @param {unknown} value
 */
function manifestPath(plugin, field, value) {
  const label = `${plugin.dir}/${MANIFEST}`;
  if (typeof value !== 'string') return fail(label, `"${field}" must have paths, got ${JSON.stringify(value)}`);
  if ((!value.startsWith('./') && value !== '.') || value.split(/[/\\]/).includes('..')) {
    return fail(label, `"${field}": the path "${value}" must start with "./" and stay in the plugin folder`);
  }
  const path = posix.normalize(value).replace(/(.)\/$/, '$1');
  if (path !== '.' && !plugin.files.has(path) && ![...plugin.files].some((file) => file.startsWith(`${path}/`))) {
    return fail(label, `"${field}": "${value}" does not exist`);
  }
  return path;
}

/**
 * The files of a component kind: from the manifest field, or else from the default folder. A folder is read
 * with its subfolders. `base` is the folder that the name of a file starts from.
 * @param {Plugin} plugin @param {string} field @param {any} value @param {string} defaultFolder @param {string} extension
 * @returns {{ file: string, base: string }[]}
 */
function partFiles(plugin, field, value, defaultFolder, extension) {
  if (value === undefined) {
    return filesIn(plugin, defaultFolder, extension).map((file) => ({ file, base: defaultFolder }));
  }
  const found = asList(value).flatMap((item) => {
    const path = manifestPath(plugin, field, item);
    if (!plugin.files.has(path)) return filesIn(plugin, path, extension).map((file) => ({ file, base: path }));
    if (!path.endsWith(extension)) fail(`${plugin.dir}/${MANIFEST}`, `"${field}": "${item}" is not a ${extension} file`);
    return [{ file: path, base: posix.dirname(path) }];
  });
  return [...new Map(found.map((item) => [item.file, item])).values()];
}

// ---------- Text files with a header

/**
 * @param {string} text @param {string} label
 * @returns {{ header: Json, body: string }}
 */
function splitHeader(text, label) {
  if (!/^---[ \t]*\r?\n/.test(text)) return { header: {}, body: text.trim() };
  const match = /---[ \t]*\r?\n([\s\S]*?)^---[ \t]*\r?(?:\n|$)/my.exec(text);
  if (!match) return fail(label, 'the frontmatter has no closing "---"');
  let header;
  try {
    header = yaml.parse(match[1]) ?? {};
  } catch (error) {
    const [reason] = /** @type {Error} */ (error).message.split('\n');
    return fail(label, `the frontmatter is not valid YAML: ${reason} Put a text with ":" or "[" in quotes`);
  }
  if (!isObject(header)) return fail(label, 'the frontmatter must have fields, for example "name: my-skill"');
  return { header, body: text.slice(match[0].length).trim() };
}

/** @param {unknown} value @param {string} field @param {string} label @returns {string | undefined} */
function textField(value, field, label) {
  if (value === undefined || value === null) return undefined;
  if (typeof value === 'object') return fail(label, `"${field}" must be a text`);
  return String(value).trim() || undefined;
}

/** Claude Code accepts more words than YAML. @param {unknown} value @param {string} field @param {string} label */
function booleanField(value, field, label) {
  if (value === undefined || value === null) return undefined;
  const word = String(value).toLowerCase();
  if (['true', 'yes', 'on', '1'].includes(word)) return true;
  if (['false', 'no', 'off', '0'].includes(word)) return false;
  return fail(label, `"${field}" must be true or false`);
}

/** A list, or a text with commas. A comma in brackets, `Agent(a, b)`, does not split. @param {unknown} value @param {string} field @param {string} label */
function toolsField(value, field, label) {
  if (value === undefined || value === null) return undefined;
  const items = typeof value === 'string' ? value.split(/,(?![^(]*\))/) : value;
  if (!Array.isArray(items) || items.some((item) => typeof item !== 'string')) {
    return fail(label, `"${field}" must be a list of tool names`);
  }
  return items.map((item) => item.trim()).filter(Boolean);
}

/**
 * The name in the header replaces the file name. Subfolders stay: `review:security`.
 * @param {string} file @param {string} base @param {string | undefined} ownName
 */
function scopedName(file, base, ownName) {
  const parts = posix.relative(base, file).split('/');
  const fileName = basename(/** @type {string} */ (parts.pop()), extname(file));
  return [...parts, ownName ?? fileName].join(':');
}

// ---------- Skills, commands, agents

/** @param {Plugin} plugin @param {string} pluginName @param {Pick<Facts, 'hooks' | 'skillStart'>} facts @returns {Component[]} */
function readSkills(plugin, pluginName, facts) {
  const { files, manifest } = plugin;
  const inFolder = (/** @type {string} */ folder) => {
    const depth = folder === '.' ? 2 : folder.split('/').length + 2;
    return filesIn(plugin, folder, '/SKILL.md').filter((file) => file.split('/').length === depth);
  };
  const found = inFolder('skills');
  if (manifest.skills !== undefined) {
    for (const item of asList(manifest.skills)) {
      const folder = manifestPath(plugin, 'skills', item);
      const direct = posix.join(folder, 'SKILL.md');
      const skills = files.has(direct) ? [direct] : inFolder(folder);
      if (!skills.length) fail(`${plugin.dir}/${MANIFEST}`, `"skills": there is no SKILL.md in "${item}"`);
      found.push(...skills);
    }
  } else if (files.has('SKILL.md') && ![...files].some((file) => file.startsWith('skills/'))) {
    found.push('SKILL.md');
  }

  return [...new Set(found)].map((file) => {
    const label = `${plugin.dir}/${file}`;
    const { header, body } = splitHeader(readText(plugin, file), label);
    const folder = file === 'SKILL.md' ? pluginName : posix.basename(posix.dirname(file));
    const prefix = `${pluginName}:`;
    let name = textField(header.name, 'name', label) ?? folder;
    if (name.startsWith(prefix)) name = name.slice(prefix.length); // Claude Code does not add it twice
    readStart(header, 'skill', name, label, facts);
    const description = textField(header.description, 'description', label);
    return { type: 'skill', name, description, file, fullText: body, format: 'markdown' };
  });
}

/** @param {Plugin} plugin @param {Pick<Facts, 'hooks' | 'skillStart'>} facts @returns {Component[]} */
function readCommands(plugin, facts) {
  const { commands } = plugin.manifest;
  /** @type {{ file: string, name: (own?: string) => string, text: string, description?: unknown }[]} */
  let found;
  if (isObject(commands)) {
    const label = `${plugin.dir}/${MANIFEST}`;
    found = Object.entries(commands).map(([name, command]) => {
      if (!isObject(command) || (typeof command.source === 'string') === (typeof command.content === 'string')) {
        return fail(label, `"commands": "${name}" needs "source" or "content", and not both`);
      }
      const { description, content, source } = command;
      if (content !== undefined) return { file: MANIFEST, name: () => name, text: content, description };
      const file = manifestPath(plugin, 'commands', source);
      if (!plugin.files.has(file)) return fail(label, `"commands": "${source}" is not a file`);
      return { file, name: () => name, text: readText(plugin, file), description };
    });
  } else {
    found = partFiles(plugin, 'commands', commands, 'commands', '.md').map(({ file, base }) => ({
      file,
      name: (own) => scopedName(file, base, own),
      text: readText(plugin, file),
    }));
  }

  return found.map((item) => {
    const label = `${plugin.dir}/${item.file}`;
    const { header, body } = splitHeader(item.text, label);
    const name = item.name(textField(header.name, 'name', label));
    readStart(header, 'command', name, label, facts);
    const description = textField(item.description ?? header.description, 'description', label);
    return { type: 'command', name, description, file: item.file, fullText: body, format: 'markdown' };
  });
}

/** Who can start a skill or a command, and its own hooks.
 * @param {Json} header @param {'skill' | 'command'} type @param {string} name @param {string} label
 * @param {Pick<Facts, 'hooks' | 'skillStart'>} facts
 */
function readStart(header, type, name, label, facts) {
  const claude = !booleanField(header['disable-model-invocation'], 'disable-model-invocation', label);
  const user = booleanField(header['user-invocable'], 'user-invocable', label) ?? true;
  if (!claude && !user) {
    fail(label, 'nobody can start it. Change "disable-model-invocation" or "user-invocable"');
  }
  facts.skillStart.push({ type, name, start: claude && user ? 'both' : user ? 'user' : 'claude' });
  if (header.hooks !== undefined && header.hooks !== null) {
    facts.hooks.push(...hookFacts(header.hooks, label).map((hook) => ({ ...hook, inside: { type, name } })));
  }
}

/** @param {Plugin} plugin @param {Pick<Facts, 'agentTools' | 'agentModels'>} facts @returns {Component[]} */
function readAgents(plugin, facts) {
  const { agents } = plugin.manifest;
  for (const item of asList(agents)) {
    if (!String(item).endsWith('.md')) fail(`${plugin.dir}/${MANIFEST}`, `"agents": "${item}" is not a .md file`);
  }
  return partFiles(plugin, 'agents', agents, 'agents', '.md').map(({ file, base }) => {
    const label = `${plugin.dir}/${file}`;
    const { header, body } = splitHeader(readText(plugin, file), label);
    const name = scopedName(file, base, textField(header.name, 'name', label));
    const tools = toolsField(header.tools, 'tools', label);
    const except = toolsField(header.disallowedTools, 'disallowedTools', label) ?? [];
    facts.agentTools.push({ agent: name, tools: tools === undefined || tools.includes('*') ? 'all' : tools, except });
    const model = textField(header.model, 'model', label);
    if (model) facts.agentModels.push({ agent: name, model });
    const description = textField(header.description, 'description', label);
    return { type: 'agent', name, description, file, fullText: body, format: 'markdown' };
  });
}

// ---------- Hooks

/**
 * The settings of a manifest field that takes files, inline objects, or a list of both, after the default file.
 * @param {Plugin} plugin @param {string} field @param {string} defaultFile
 * @returns {{ file: string, value: any, inline: boolean }[]}
 */
function settings(plugin, field, defaultFile) {
  const read = (/** @type {string} */ file) => ({
    file,
    value: readJson(join(plugin.path, file), `${plugin.dir}/${file}`),
    inline: false,
  });
  const found = plugin.files.has(defaultFile) ? [read(defaultFile)] : [];
  for (const item of asList(plugin.manifest[field])) {
    if (isObject(item)) {
      found.push({ file: MANIFEST, value: item, inline: true });
      continue;
    }
    const file = manifestPath(plugin, field, item);
    if (!file.endsWith('.json') || !plugin.files.has(file)) {
      fail(`${plugin.dir}/${MANIFEST}`, `"${field}": "${item}" is not a .json file`);
    }
    if (!found.some((other) => other.file === file)) found.push(read(file));
  }
  return found;
}

/** All hooks of a plugin are one component. @param {Plugin} plugin @param {string} pluginName @param {Pick<Facts, 'hooks' | 'otherParts'>} facts @returns {Component[]} */
function readHooks(plugin, pluginName, facts) {
  /** @type {Map<string, any[]>} */
  const events = new Map();
  /** @type {{ file: string, description?: string }[]} */
  const sources = [];
  /** @type {HookFact[]} */
  const own = [];
  for (const { file, value, inline } of settings(plugin, 'hooks', HOOKS)) {
    const label = `${plugin.dir}/${file}`;
    if (!isObject(value)) return fail(label, 'must be a JSON object');
    const map = inline ? value : value.hooks;
    if (!inline && value.modules !== undefined) {
      for (const module of asList(value.modules)) {
        const name = posix.join(posix.dirname(file), String(module));
        if (!plugin.files.has(name)) fail(label, `"modules": "${module}" does not exist in the plugin folder`);
        facts.otherParts.push({ kind: 'mod', name });
      }
      if (map === undefined) continue;
    }
    if (map === undefined) fail(label, 'the events must be inside "hooks"');
    const hooks = hookFacts(map, label);
    if (!hooks.length) continue;
    own.push(...hooks);
    sources.push({ file, description: inline ? undefined : textField(value.description, 'description', label) });
    for (const [event, groups] of Object.entries(map)) events.set(event, [...(events.get(event) ?? []), ...groups]);
  }
  facts.hooks.unshift(...own);
  if (!own.length) return [];
  const fullText = JSON.stringify({ hooks: Object.fromEntries(events) }, null, 2);
  return [{ type: 'hooks', name: `${pluginName} hooks`, ...sources[0], fullText, format: 'json' }];
}

/** @param {unknown} map Event → groups of hooks @param {string} label @returns {HookFact[]} */
function hookFacts(map, label) {
  if (!isObject(map)) return fail(label, '"hooks" must have event names, for example "PreToolUse"');
  return Object.entries(map).flatMap(([event, groups]) => {
    if (!Array.isArray(groups)) return fail(label, `the hooks of "${event}" must be a list`);
    return groups.flatMap((group) => {
      if (!isObject(group) || !Array.isArray(group.hooks)) {
        return fail(label, `each item of "${event}" needs a list "hooks"`);
      }
      const matcher = textField(group.matcher, 'matcher', label);
      return group.hooks.map((/** @type {unknown} */ hook) => ({
        event,
        ...(matcher && matcher !== '*' && { matcher }),
        ...hookAction(hook, event, label),
      }));
    });
  });
}

/** @param {unknown} hook @param {string} event @param {string} label @returns {{ kind: HookKind, value: string }} */
function hookAction(hook, event, label) {
  if (!isObject(hook)) return fail(label, `a hook of "${event}" is not an object`);
  const text = (/** @type {string} */ field) => {
    const value = hook[field];
    return typeof value === 'string' && value ? value : fail(label, `a hook of "${event}" needs "${field}"`);
  };
  switch (hook.type) {
    case 'command':
      return { kind: 'command', value: commandLine(text('command'), hook.args, label) };
    case 'http':
      return { kind: 'http', value: text('url') };
    case 'mcp_tool':
      return { kind: 'mcp_tool', value: `${text('server')}/${text('tool')}` };
    case 'prompt':
    case 'agent':
      return { kind: hook.type, value: text('prompt') };
    default:
      return fail(label, `a hook of "${event}" has the unknown type ${JSON.stringify(hook.type)}`);
  }
}

/** One line to read, not to run. An argument with a space or a quote is shown in quotes.
 * @param {string} command @param {unknown} args @param {string} label
 */
function commandLine(command, args, label) {
  if (args === undefined) return command;
  if (!Array.isArray(args)) return fail(label, `"args" of "${command}" must be a list`);
  return [command, ...args.map(String).map((arg) => (/^[^\s"']+$/.test(arg) ? arg : JSON.stringify(arg)))].join(' ');
}

// ---------- MCP servers

/** @param {Plugin} plugin @param {Pick<Facts, 'mcpServers'>} facts @returns {Component[]} */
function readMcpServers(plugin, facts) {
  const list = asList(plugin.manifest.mcpServers);
  const isBundle = (/** @type {unknown} */ item) => typeof item === 'string' && BUNDLE.test(item);
  /** A later server replaces an earlier one with the same name.
   * @type {Map<string, { file: string, config: Json, fact: McpServerFact }>} */
  const servers = new Map();
  const others = { ...plugin, manifest: { mcpServers: list.filter((item) => !isBundle(item)) } };
  for (const { file, value, inline } of settings(others, 'mcpServers', '.mcp.json')) {
    const label = `${plugin.dir}/${file}`;
    if (!isObject(value)) return fail(label, 'must be a JSON object');
    const map = inline ? value : (value.mcpServers ?? value);
    if (!isObject(map)) return fail(label, '"mcpServers" must be an object');
    for (const [name, config] of Object.entries(map)) {
      servers.set(name, { file, config, fact: mcpFact(name, config, label) });
    }
  }
  for (const item of list.filter(isBundle)) {
    const value = item.startsWith('https://') ? item : manifestPath(plugin, 'mcpServers', item);
    const name = posix.basename(value);
    // The real name is inside the package. Two packages with one file name must not hide each other.
    if (servers.has(name)) fail(`${plugin.dir}/${MANIFEST}`, `"mcpServers": two servers have the name "${name}"`);
    servers.set(name, { file: MANIFEST, config: { bundle: item }, fact: { name, kind: 'bundle', value } });
  }
  return [...servers].map(([name, { file, config, fact }]) => {
    facts.mcpServers.push(fact);
    return { type: 'mcp', name, file, fullText: JSON.stringify({ [name]: config }, null, 2), format: 'json' };
  });
}

/** @param {string} name @param {unknown} config @param {string} label @returns {McpServerFact} */
function mcpFact(name, config, label) {
  if (!isObject(config)) return fail(label, `the MCP server "${name}" must be an object`);
  if (config.type === undefined || config.type === 'stdio') {
    if (typeof config.command !== 'string' || !config.command) {
      return fail(label, `the MCP server "${name}" needs "command", or "type" and "url"`);
    }
    return { name, kind: 'command', value: commandLine(config.command, config.args, label) };
  }
  if (typeof config.url !== 'string' || !config.url) return fail(label, `the MCP server "${name}" needs "url"`);
  const headersCommand = textField(config.headersHelper, 'headersHelper', label);
  return { name, kind: 'url', value: config.url, ...(headersCommand && { headersCommand }) };
}

// ---------- Parts without a card

/** @param {Plugin} plugin @returns {OtherPartFact[]} */
function readOtherParts(plugin) {
  const { files, manifest } = plugin;
  const label = `${plugin.dir}/${MANIFEST}`;
  const experimental = manifest.experimental ?? {};
  if (!isObject(experimental)) return fail(label, '"experimental" must be an object');
  /** @type {OtherPartFact[]} */
  const parts = [];

  const monitorSource = experimental.monitors ?? manifest.monitors;
  const monitorFile =
    typeof monitorSource === 'string' ? manifestPath(plugin, 'monitors', monitorSource) : 'monitors/monitors.json';
  const inline = monitorSource !== undefined && typeof monitorSource !== 'string';
  if (inline || files.has(monitorFile)) {
    const file = `${plugin.dir}/${inline ? MANIFEST : monitorFile}`;
    const monitors = inline ? monitorSource : readJson(join(plugin.path, monitorFile), file);
    if (!Array.isArray(monitors)) return fail(file, 'the monitors must be a list');
    for (const monitor of monitors) {
      if (typeof monitor?.name !== 'string' || typeof monitor.command !== 'string') {
        fail(file, 'each monitor needs "name" and "command"');
      }
      parts.push({ kind: 'monitor', name: monitor.name, detail: monitor.command });
    }
  } else if (monitorSource !== undefined) {
    fail(label, `"monitors": "${monitorSource}" is not a file`);
  }

  /** @type {Map<string, OtherPartFact>} */
  const languageServers = new Map(); // a later server replaces an earlier one
  for (const { file, value } of settings(plugin, 'lspServers', '.lsp.json')) {
    const source = `${plugin.dir}/${file}`;
    if (!isObject(value)) return fail(source, 'must be a JSON object');
    for (const [name, config] of Object.entries(value)) {
      if (typeof config?.command !== 'string') fail(source, `the language server "${name}" needs "command"`);
      languageServers.set(name, { kind: 'lsp-server', name, detail: commandLine(config.command, config.args, source) });
    }
  }
  parts.push(...languageServers.values());

  for (const { file } of partFiles(plugin, 'themes', experimental.themes ?? manifest.themes, 'themes', '.json')) {
    const theme = readJsonObject(join(plugin.path, file), `${plugin.dir}/${file}`);
    parts.push({ kind: 'theme', name: textField(theme.name, 'name', `${plugin.dir}/${file}`) ?? file });
  }
  for (const { file } of partFiles(plugin, 'outputStyles', manifest.outputStyles, 'output-styles', '.md')) {
    const { header } = splitHeader(readText(plugin, file), `${plugin.dir}/${file}`);
    const name = textField(header.name, 'name', `${plugin.dir}/${file}`) ?? posix.basename(file, '.md');
    parts.push({ kind: 'output-style', name });
  }
  for (const { file } of partFiles(plugin, 'workflows', manifest.workflows, 'workflows', '.js')) {
    parts.push({ kind: 'workflow', name: file }); // the real name is in the code, and the code is never run
  }

  /** @type {[prefix: string, options: unknown][]} */
  const userConfigs = [['', manifest.userConfig]];
  for (const channel of asList(manifest.channels)) {
    if (typeof channel?.server !== 'string') fail(label, 'each item of "channels" needs "server"');
    const name = textField(channel.displayName, 'displayName', label) ?? channel.server;
    parts.push({ kind: 'channel', name, detail: channel.server });
    userConfigs.push([`${channel.server}.`, channel.userConfig]);
  }
  for (const [prefix, options] of userConfigs) {
    if (options === undefined) continue;
    if (!isObject(options)) return fail(label, '"userConfig" must be an object');
    for (const [key, option] of Object.entries(options)) {
      const detail = textField(option?.title, 'title', label);
      parts.push({ kind: 'user-config', name: prefix + key, ...(detail && { detail }) });
    }
  }

  for (const file of files) if (/^bin\/[^/]+$/.test(file)) parts.push({ kind: 'program', name: file });

  // Claude Code installs the packages only when there is a lockfile that it can read.
  if (files.has('package.json') && LOCKFILES.some((file) => files.has(file))) {
    const file = `${plugin.dir}/package.json`;
    const { dependencies = {}, optionalDependencies = {} } = readJsonObject(join(plugin.path, 'package.json'), file);
    if (!isObject(dependencies) || !isObject(optionalDependencies)) fail(file, 'the dependencies must be an object');
    for (const [name, version] of Object.entries({ ...dependencies, ...optionalDependencies })) {
      parts.push({ kind: 'npm-package', name, detail: String(version) });
    }
  }

  const unknown = [
    ...Object.entries(manifest).filter(([field]) => !KNOWN_FIELDS.has(field)),
    ...Object.entries(experimental)
      .filter(([field]) => !KNOWN_EXPERIMENTAL_FIELDS.has(field))
      .map(([field, value]) => [`experimental.${field}`, value]),
  ];
  for (const [name, value] of unknown) parts.push({ kind: 'manifest-field', name, detail: JSON.stringify(value) });
  return parts;
}

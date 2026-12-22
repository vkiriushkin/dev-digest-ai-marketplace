#!/usr/bin/env node
// Checks the marketplace. First the rules that `claude plugin validate` does not
// cover, then `claude plugin validate --strict` on the catalog and each plugin.
//
// Usage: node scripts/check.mjs [--base <git ref>]
//   --base  also require a higher version in each plugin changed since <git ref>
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const CATALOG = '.claude-plugin/marketplace.json';
const MANIFEST = '.claude-plugin/plugin.json';
// Claude Code drops these fields from plugin agents without a warning.
const IGNORED_AGENT_FIELDS = /^(hooks|permissionMode|mcpServers|initialPrompt)\s*:/gm;

// With this field, a skill or command uses the tools without asking the user.
const PREAPPROVED_TOOLS = /^allowed-tools\s*:/m;

// A folder without a manifest is allowed when its README has this line.
const PLANNED = /^Status: planned$/m;
const FORBIDDEN_CONTENT = [
  ['a private key', /-----BEGIN [A-Z ]*PRIVATE KEY-----/],
  ['a GitHub token', /\b(?:gh[pousr]_[A-Za-z0-9]{36}|github_pat_[A-Za-z0-9_]{40})/],
  ['an API key', /\bsk-[A-Za-z0-9_-]{32}/],
  ['an AWS access key', /\bAKIA[A-Z0-9]{16}\b/],
  ['a Slack token', /\bxox[abprs]-[A-Za-z0-9-]{10}/],
  ['an absolute home path', /(?:\/(?:Users|home)\/|\b[A-Z]:\\Users\\)[A-Za-z0-9]/],
];

// Plugins must work in any project. Only the name of this marketplace may appear.
// The notices are different: they must name the repository that a file comes from.
const PROJECT_TRACE = /dev-?digest(?!-ai-marketplace)|\breviewer-core\b|\brepo-intel\b/i;
const NOTICES = 'THIRD-PARTY-NOTICES.md';
const SHARED_GUARD = 'shared/agent-guard';

const readJson = (path) => JSON.parse(readFileSync(path, 'utf8'));

function pluginDirs(root) {
  const dir = join(root, 'plugins');
  if (!existsSync(dir)) return [];
  return readdirSync(dir, { withFileTypes: true })
    .filter((e) => e.isDirectory())
    .map((e) => e.name)
    .sort();
}

export const isEnvFile = (name) => /^\.env($|\.)/.test(name) && name !== '.env.example';

const frontmatterOf = (text) => text.match(/^---\r?\n([\s\S]*?)\r?\n---/)?.[1] ?? '';

/** Skills and commands must not approve their own tools. */
function checkPreapprovedTools(dir, path) {
  return ['skills', 'commands'].flatMap((folder) => {
    const root = join(path, folder);
    if (!existsSync(root)) return [];
    return readdirSync(root, { recursive: true })
      .filter((f) => (folder === 'skills' ? /(^|[\\/])SKILL\.md$/ : /\.md$/).test(f))
      .filter((f) => PREAPPROVED_TOOLS.test(frontmatterOf(readFileSync(join(root, f), 'utf8'))))
      .map((f) => `${dir}/${folder}/${f}: remove "allowed-tools", it skips the permission question (see docs/SECURITY.md)`);
  });
}

/** Secrets, absolute home paths and names of one project in a plugin folder. */
function checkContent(dir, path) {
  const errors = [];
  for (const entry of readdirSync(path, { recursive: true, withFileTypes: true })) {
    if (!entry.isFile()) continue;
    const full = join(entry.parentPath, entry.name);
    const file = `${dir}/${relative(path, full)}`;
    if (file.includes('/node_modules/')) continue;
    if (isEnvFile(entry.name)) {
      errors.push(`${file}: do not commit .env files`);
      continue; // never open it
    }
    readFileSync(full, 'utf8').split('\n').forEach((line, i) => {
      for (const [what, pattern] of FORBIDDEN_CONTENT) {
        if (pattern.test(line)) errors.push(`${file}:${i + 1}: contains ${what} (see docs/SECURITY.md)`);
      }
      if (entry.name !== NOTICES && PROJECT_TRACE.test(line)) errors.push(`${file}:${i + 1}: names one project (see docs/PLUGIN-GUIDELINES.md)`);
    });
  }
  return errors;
}

/** A plugin's copy of the shared guard must be equal to the source. */
function checkGuardCopy(root, dir) {
  const source = join(root, SHARED_GUARD);
  const copy = join(root, 'plugins', dir, 'scripts', 'agent-guard');
  if (!existsSync(copy)) return [];
  const names = (path) => (existsSync(path) ? readdirSync(path, { withFileTypes: true }).filter((e) => e.isFile()).map((e) => e.name) : []);
  const files = [...new Set([...names(source), ...names(copy)])];
  const read = (path) => (existsSync(path) ? readFileSync(path, 'utf8') : undefined);
  return files
    .filter((f) => read(join(source, f)) !== read(join(copy, f)))
    .map((f) => `${dir}: scripts/agent-guard/${f} differs from ${SHARED_GUARD}/ (run: node scripts/sync-shared.mjs)`);
}

/** Rules for the catalog and plugin files. Returns a list of error messages. */
export function checkFiles(root) {
  const errors = [];
  const { plugins } = readJson(join(root, CATALOG));
  const dirs = pluginDirs(root);

  for (const entry of plugins) {
    if ('version' in entry) errors.push(`${entry.name}: remove "version" from the catalog, keep it in plugin.json`);
    if (typeof entry.source !== 'string') continue; // remote plugin
    if (entry.source !== `./plugins/${entry.name}`) {
      errors.push(`${entry.name}: "source" must be "./plugins/${entry.name}"`);
    } else if (!dirs.includes(entry.name)) {
      errors.push(`${entry.name}: folder plugins/${entry.name} does not exist`);
    }
  }

  for (const dir of dirs) {
    const path = join(root, 'plugins', dir);
    const listed = plugins.some((p) => p.source === `./plugins/${dir}`);
    const readme = existsSync(join(path, 'README.md')) ? readFileSync(join(path, 'README.md'), 'utf8') : undefined;
    const planned = PLANNED.test(readme ?? '');
    errors.push(...checkContent(dir, path));
    if (readme === undefined) errors.push(`${dir}: README.md is missing`);
    if (!existsSync(join(path, MANIFEST))) {
      if (listed || !planned) {
        errors.push(`${dir}: ${MANIFEST} is missing (a planned plugin needs "Status: planned" in README.md and no catalog entry)`);
      }
      continue;
    }
    if (planned) errors.push(`${dir}: has a manifest, so remove "Status: planned" from README.md`);
    if (!listed) errors.push(`${dir}: not listed in ${CATALOG}`);
    const { name, version, dependencies = [] } = readJson(join(path, MANIFEST));
    if (name !== dir) errors.push(`${dir}: plugin.json has the name "${name}", expected "${dir}"`);
    if (!parseVersion(version)) errors.push(`${dir}: "version" must look like 1.2.3, got "${version}"`);
    const changelog = join(path, 'CHANGELOG.md');
    if (!existsSync(changelog)) errors.push(`${dir}: CHANGELOG.md is missing`);
    else if (!readFileSync(changelog, 'utf8').split('\n').some((l) => l.startsWith(`## ${version} `) || l === `## ${version}`)) {
      errors.push(`${dir}: CHANGELOG.md has no section "## ${version}"`);
    }
    errors.push(...checkGuardCopy(root, dir), ...checkPreapprovedTools(dir, path));
    for (const dep of dependencies) {
      const depName = typeof dep === 'string' ? dep : dep.name;
      if (dep.marketplace || !plugins.some((p) => p.name === depName)) {
        errors.push(`${dir}: dependency "${depName}" is not in this marketplace (see CONTRIBUTING.md)`);
      }
    }

    const agents = join(path, 'agents');
    if (!existsSync(agents)) continue;
    for (const file of readdirSync(agents, { recursive: true }).filter((f) => f.endsWith('.md'))) {
      const frontmatter = frontmatterOf(readFileSync(join(agents, file), 'utf8'));
      for (const [, field] of frontmatter.matchAll(IGNORED_AGENT_FIELDS)) {
        errors.push(`${dir}/agents/${file}: "${field}" does nothing in a plugin agent (see docs/PLUGIN-GUIDELINES.md)`);
      }
    }
  }
  return errors;
}

function parseVersion(version) {
  return /^(\d+)\.(\d+)\.(\d+)$/.exec(version ?? '')?.slice(1).map(Number);
}

function isHigher(next, prev) {
  const [a, b] = [parseVersion(next), parseVersion(prev)];
  if (!a || !b) return next !== prev;
  const i = a.findIndex((n, k) => n !== b[k]);
  return i !== -1 && a[i] > b[i];
}

/** Each plugin changed since `base` needs a higher version. New plugins are fine. */
export function checkVersions(root, base) {
  const git = (...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8' });
  const mergeBase = git('merge-base', base, 'HEAD').trim();
  const errors = [];
  for (const dir of pluginDirs(root)) {
    const manifest = `plugins/${dir}/${MANIFEST}`;
    if (!existsSync(join(root, manifest))) continue; // reported by checkFiles
    if (!git('ls-tree', mergeBase, '--', manifest).trim()) continue; // new plugin
    const changed =
      git('diff', '--name-only', mergeBase, '--', `plugins/${dir}`) +
      git('ls-files', '--others', '--exclude-standard', '--', `plugins/${dir}`);
    if (!changed.trim()) continue;
    const prev = JSON.parse(git('show', `${mergeBase}:${manifest}`)).version;
    const next = readJson(join(root, manifest)).version;
    if (!isHigher(next, prev)) errors.push(`${dir}: files changed, so increase "version" (${prev} → ${next})`);
  }
  return errors;
}

function validate(root) {
  const errors = [];
  const run = (path, args) => {
    const { status, error } = spawnSync('claude', ['plugin', 'validate', path, ...args], { cwd: root, stdio: 'inherit' });
    if (error) errors.push(`cannot run "claude": ${error.message}`);
    else if (status !== 0) errors.push(`claude plugin validate ${path} failed`);
  };
  // An empty catalog is a warning, and --strict turns it into an error.
  run('.', readJson(join(root, CATALOG)).plugins.length ? ['--strict'] : []);
  for (const dir of pluginDirs(root)) {
    if (existsSync(join(root, 'plugins', dir, MANIFEST))) run(`plugins/${dir}`, ['--strict']);
  }
  return errors;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const root = dirname(dirname(fileURLToPath(import.meta.url)));
  const i = process.argv.indexOf('--base');
  const base = i === -1 ? undefined : process.argv[i + 1];
  if (i !== -1 && !base) {
    console.error('--base needs a git ref');
    process.exit(2);
  }
  const errors = [...checkFiles(root), ...(base ? checkVersions(root, base) : []), ...validate(root)];
  for (const e of errors) console.error(`✘ ${e}`);
  if (errors.length) process.exit(1);
  console.log('✔ All checks passed');
}

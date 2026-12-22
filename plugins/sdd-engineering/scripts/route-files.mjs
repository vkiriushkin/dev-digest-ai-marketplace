#!/usr/bin/env node
// Which skills apply to which files. The planner, the implementer and the
// skill-read check all use this script, so they get the same answer.
//
//   node route-files.mjs [--json] <path>...            for a plan: files may not exist yet
//   node route-files.mjs [--json] --changed [<ref>]    changed files against <ref> (default: HEAD), with their diff
//
// Rules: `routing` in .claude/engineering-plugins.json, plus DEFAULT_RULES
// (turn them off with "defaultRouting": false). A rule:
//   files, exclude  path patterns
//   dependency      only when the nearest package.json has this npm package
//   whenDiff        only when an added or removed line matches one of these regular expressions
//   skills          full skill names: `<plugin>:<skill>`, or `<skill>` from the project
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, realpathSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadSettings, matchesAny, projectRoot } from './agent-guard/project.mjs';

const IGNORE = ['**/node_modules/**', '**/dist/**', '**/build/**', '**/.next/**', '**/*.lock', '**/pnpm-lock.yaml', '**/package-lock.json', '**/*.tsbuildinfo'];
const TESTS = ['**/*.{test,spec}.{ts,tsx,js,jsx}', '**/{test,tests,__tests__}/**'];
const CODE = ['**/*.{ts,tsx,js,jsx,mts,cts,mjs,cjs}'];
const pp = (...names) => names.map((n) => `engineering-paved-path:${n}`);

export const DEFAULT_RULES = [
  { files: CODE, exclude: TESTS, skills: pp('security') },
  { files: ['**/*.{tsx,jsx}', '**/use*.ts'], exclude: TESTS, dependency: 'react', skills: pp('frontend-ui-architecture', 'react-best-practices') },
  { files: ['**/*.{test,spec}.{tsx,jsx}'], dependency: 'react', skills: pp('react-testing-library') },
  { files: ['**/*.{test,spec}.ts'], exclude: ['**/*.it.test.ts'], dependency: 'vitest', skills: pp('unit-testing') },
  {
    files: ['**/{routes,service,repository,domain,ports}.ts', '**/*.{routes,service,repository,repo}.ts', '**/{adapters,repositories,domain}/**/*.ts'],
    exclude: TESTS,
    skills: pp('onion-architecture'),
  },
  { files: ['**/{routes,app,server}.ts', '**/*.routes.ts', '**/routes/**/*.ts'], exclude: TESTS, dependency: 'fastify', skills: pp('fastify-best-practices') },
  { files: ['**/{schema,repository}.ts', '**/*.{schema,repository,repo}.ts', '**/{schema,repositories}/**/*.ts'], exclude: TESTS, dependency: 'drizzle-orm', skills: pp('drizzle-orm-patterns') },
  { files: ['**/migrations/**/*.sql'], skills: pp('postgresql-table-design') },
  { files: CODE, exclude: TESTS, whenDiff: ['from [\'"]zod[\'"]', '\\bz\\.[a-zA-Z]+\\('], skills: pp('zod') },
  {
    files: ['**/*.{ts,tsx}'],
    exclude: TESTS,
    whenDiff: ['^[+-]\\s*(export\\s+)?(type|interface)\\s+\\w+', '\\bas\\s+(unknown|any)\\b', ':\\s*any\\b', '<[A-Z]\\w*\\s+extends\\s'],
    skills: pp('typescript-expert'),
  },
  { files: ['**/*.md'], whenDiff: ['^[+-]\\s*```mermaid'], skills: pp('mermaid-diagram') },
];

const git = (root, args) => execFileSync('git', args, { cwd: root, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, stdio: ['ignore', 'pipe', 'ignore'] });
const normalize = (p) => p.replaceAll('\\', '/').replace(/^\.\//, '');

/** True if the nearest package.json above the file names the npm package. */
function hasDependency(root, path, name) {
  for (let dir = dirname(path); ; dir = dirname(dir)) {
    const manifest = join(root, dir, 'package.json');
    if (existsSync(manifest)) {
      const { dependencies, devDependencies, peerDependencies } = JSON.parse(readFileSync(manifest, 'utf8'));
      return [dependencies, devDependencies, peerDependencies].some((d) => d && Object.hasOwn(d, name));
    }
    if (dir === '.' || dir === '/') return false;
  }
}

/** Hash of a skill of the project. Skills of a plugin change only with the plugin's version, so they have none. */
export function skillHash(root, name) {
  const file = join(root, '.claude', 'skills', name, 'SKILL.md');
  if (name.includes(':')) return 'plugin';
  return existsSync(file) ? createHash('sha256').update(readFileSync(file)).digest('hex').slice(0, 12) : 'not found';
}

/**
 * Routes paths to skills. `diffs` maps path → diff text. Without it, rules
 * with `whenDiff` go to `conditional`.
 * Returns { files: [{ path, skills, conditional }], skills: { name: hash } }.
 */
export function routeFiles(root, paths, { diffs = null, settings = loadSettings(root) } = {}) {
  const rules = [...settings.routing, ...(settings.defaultRouting ? DEFAULT_RULES : [])];
  const files = [...new Set(paths.map(normalize))].map((path) => {
    const skills = new Set();
    const conditional = new Set();
    for (const r of matchesAny(path, IGNORE) ? [] : rules) {
      if (!matchesAny(path, r.files) || matchesAny(path, r.exclude ?? [])) continue;
      if (r.dependency && !hasDependency(root, path, r.dependency)) continue;
      if (!r.whenDiff?.length) r.skills.forEach((s) => skills.add(s));
      else if (!diffs) r.skills.forEach((s) => conditional.add(s));
      else {
        const lines = (diffs.get(path) ?? '').split('\n').filter((l) => /^[+-](?![+-]{2} )/.test(l));
        if (r.whenDiff.some((rx) => lines.some((l) => new RegExp(rx).test(l)))) r.skills.forEach((s) => skills.add(s));
      }
    }
    return { path, skills: [...skills].sort(), conditional: [...conditional].filter((s) => !skills.has(s)).sort() };
  });
  const names = new Set(files.flatMap((f) => [...f.skills, ...f.conditional]));
  return { files, skills: Object.fromEntries([...names].sort().map((n) => [n, skillHash(root, n)])) };
}

/** Diffs of the working tree against `ref`. New files count as fully added. */
export function workingTreeDiffs(root, ref = 'HEAD') {
  const diffs = new Map();
  const list = (args) => git(root, args).split('\0').filter(Boolean);
  for (const p of list(['diff', '--name-only', '--diff-filter=d', '--no-renames', '-z', ref])) diffs.set(p, git(root, ['diff', '--no-renames', ref, '--', p]));
  for (const p of list(['ls-files', '--others', '--exclude-standard', '-z'])) {
    diffs.set(p, readFileSync(join(root, p), 'utf8').split('\n').map((l) => `+${l}`).join('\n'));
  }
  return diffs;
}

export function toMarkdown({ files, skills }) {
  const cell = (names) => names.join(', ') || '—';
  return [
    '| File | Skills | If the diff matches |',
    '|---|---|---|',
    ...files.map((f) => `| \`${f.path}\` | ${cell(f.skills)} | ${cell(f.conditional)} |`),
    '',
    '| Skill | Hash |',
    '|---|---|',
    ...Object.entries(skills).map(([name, hash]) => `| ${name} | \`${hash}\` |`),
  ].join('\n');
}

function main(argv) {
  const json = argv.includes('--json');
  const changed = argv.includes('--changed');
  const rest = argv.filter((a) => a !== '--json' && a !== '--changed');
  if (rest.some((a) => a.startsWith('-')) || (changed ? rest.length > 1 : !rest.length)) {
    console.error('Usage: route-files.mjs [--json] <path>... | route-files.mjs [--json] --changed [<ref>]');
    return 2;
  }
  const root = projectRoot(process.cwd());
  const diffs = changed ? workingTreeDiffs(root, rest[0]) : null;
  const result = routeFiles(root, changed ? [...diffs.keys()] : rest, { diffs });
  console.log(json ? JSON.stringify(result, null, 2) : toMarkdown(result));
  return 0;
}

if (process.argv[1] && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url))) process.exitCode = main(process.argv.slice(2));

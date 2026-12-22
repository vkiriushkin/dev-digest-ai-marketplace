// The project that a plugin works in: its root folder and its optional settings file.
import { existsSync, readFileSync, realpathSync, statSync } from 'node:fs';
import { dirname, join, resolve, sep } from 'node:path';
import { tokenize } from './bash-policy.mjs';

/** Optional file in the user's project. The README of each plugin describes the keys. */
export const SETTINGS_FILE = '.claude/engineering-plugins.json';

/**
 * The project root. Normally CLAUDE_PROJECT_DIR. When the agent works in a git
 * worktree of that project, CLAUDE_PROJECT_DIR still names the main checkout,
 * so the worktree folder is used instead.
 */
export function projectRoot(cwd, projectDir = process.env.CLAUDE_PROJECT_DIR) {
  const main = realpathSync(projectDir || cwd || process.cwd());
  if (!cwd || !existsSync(cwd)) return main;
  for (let dir = realpathSync(cwd); ; dir = dirname(dir)) {
    if (dir === main) return main;
    const dotGit = join(dir, '.git');
    if (existsSync(dotGit)) {
      if (!statSync(dotGit).isFile()) return main;
      const gitdir = /^gitdir:\s*(.+)$/m.exec(readFileSync(dotGit, 'utf8'))?.[1]?.trim();
      const worktrees = join(main, '.git', 'worktrees') + sep;
      return gitdir && resolve(dir, gitdir).startsWith(worktrees) ? dir : main;
    }
    if (dirname(dir) === dir) return main;
  }
}

const isList = (v) => Array.isArray(v) && v.every((x) => typeof x === 'string' && x);
const fail = (what) => {
  throw new Error(`${SETTINGS_FILE}: ${what}`);
};

/** Splits one configured command into words. It must be one plain command. */
function words(command, where) {
  const segments = typeof command === 'string' ? tokenize(command) : 'not a text';
  if (typeof segments === 'string') fail(`${where}: ${segments}`);
  if (segments.length !== 1) fail(`${where}: write one command without &&, | or ;`);
  return segments[0];
}

/** Reads and checks the settings. A missing file gives the defaults; a wrong file throws. */
export function loadSettings(root) {
  const path = join(root, SETTINGS_FILE);
  let raw = {};
  if (existsSync(path)) {
    try {
      raw = JSON.parse(readFileSync(path, 'utf8'));
    } catch (err) {
      fail(`not valid JSON (${err.message})`);
    }
  }
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) fail('must be a JSON object');

  const packages = {};
  for (const [dir, p] of Object.entries(raw.packages ?? {})) {
    const at = `packages["${dir}"]`;
    const generate = p.generate ?? [];
    if (!isList(generate)) fail(`${at}.generate must be a list of commands`);
    packages[dir === '.' ? '' : dir.replace(/^\.\/|\/$/g, '')] = {
      exact: ['typecheck', 'test'].filter((k) => p[k]).map((k) => words(p[k], `${at}.${k}`)),
      filtered: p.testFile ? [words(p.testFile, `${at}.testFile`)] : [],
      generate: generate.map((c) => words(c, `${at}.generate`)),
    };
  }
  for (const key of ['protected', 'appendOnly', 'testPaths', 'securityTriggers']) {
    if (raw[key] !== undefined && !isList(raw[key])) fail(`"${key}" must be a list of path patterns`);
  }
  for (const [i, r] of (raw.routing ?? []).entries()) {
    if (!isList(r?.files) || !isList(r?.skills)) fail(`routing[${i}] needs "files" and "skills" lists`);
  }
  return {
    exists: existsSync(path),
    packages,
    protected: raw.protected ?? [],
    appendOnly: raw.appendOnly ?? [],
    testPaths: raw.testPaths ?? [],
    securityTriggers: raw.securityTriggers ?? [],
    routing: raw.routing ?? [],
    defaultRouting: raw.defaultRouting !== false,
  };
}

/** `**` = any folders, `*` = any text without `/`, `{a,b}` = one of them. */
export function globToRegExp(glob) {
  let out = '';
  let group = false;
  for (let i = 0; i < glob.length; i++) {
    const c = glob[i];
    if (c === '*' && glob[i + 1] === '*') {
      i++;
      if (glob[i + 1] === '/') {
        i++;
        out += '(?:.*/)?';
      } else out += '.*';
    } else if (c === '*') out += '[^/]*';
    else if (c === '?') out += '[^/]';
    else if (c === '{') {
      group = true;
      out += '(?:';
    } else if (c === '}' && group) {
      group = false;
      out += ')';
    } else if (c === ',' && group) out += '|';
    else out += c.replace(/[\\^$.|+()[\]{}]/g, '\\$&');
  }
  return new RegExp(`^${out}$`, 'i');
}

export const matchesAny = (path, globs) => globs.some((g) => globToRegExp(g).test(path));

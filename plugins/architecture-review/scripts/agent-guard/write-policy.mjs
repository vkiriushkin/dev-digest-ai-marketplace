// Which files a guarded agent may write (Edit, Write, MultiEdit, NotebookEdit).
import { execFileSync } from 'node:child_process';
import { existsSync, realpathSync } from 'node:fs';
import { dirname, isAbsolute, relative, resolve } from 'node:path';
import { matchesAny } from './project.mjs';
import { secretWordReason } from './secret-paths.mjs';

// No agent writes these. Patterns match the lower-case path from the project root.
const DENY = [
  [/^\.claude\//, '.claude/ holds agents, hooks and settings; an agent must not change its own rules'],
  [/(^|\/)\.git(\/|$)/, 'never write inside .git'],
  [/^\.(github|gitlab|circleci)\/|^\.gitlab-ci\.yml$/, 'CI settings are for the main session'],
  [
    /(^|\/)(package\.json|package-lock\.json|npm-shrinkwrap\.json|pnpm-lock\.yaml|pnpm-workspace\.yaml|yarn\.lock|bun\.lockb?|cargo\.(toml|lock)|go\.(mod|sum)|pyproject\.toml|poetry\.lock|uv\.lock|requirements[^/]*\.txt|gemfile(\.lock)?)$/,
    'dependency changes need the user: report them instead',
  ],
  [/(^|\/)(\.npmrc|\.pnpmfile\.c?js|\.yarnrc(\.ya?ml)?)$/, 'package manager settings can run code on install'],
  [/(^|\/)(claude|agents)\.md$/, 'instructions for agents are for the main session'],
  [/(^|\/)(docker-)?compose[^/]*\.ya?ml$/, 'the Docker setup is for the main session'],
];

const SPEC = /^(?:[\w.-]+\/)*specs\/spec-\d{2,}-[a-z0-9]+(-[a-z0-9]+)*\.md$/;
const PLAN = /^(?:[\w.-]+\/)*plans\/plan-\d{2,}-[a-z0-9]+(-[a-z0-9]+)*\.md$/;
const SPEC_OR_PLAN = (p) => SPEC.test(p) || PLAN.test(p);

const TEST_PATHS = [
  /\.(test|spec)\.[a-z]+$/,
  /(^|\/)(test|tests|__tests__)\//,
  /_test\.(go|py|rb|exs)$/,
  /(^|\/)test_[^/]*\.py$/,
];

const DOC_DENY = [
  [/(^|\/)insights\.md$/, 'INSIGHTS.md is written by the engineering-insights skill in the main session'],
  [/(^|\/)specs\//, 'specs are for spec-creator and the user'],
  [/(^|\/)plans\//, 'plans are for implementation-planner'],
];

/** What each kind of agent may write: `(lowerPath, settings) => null | reason`. */
export const WRITES = {
  spec: (p) => (SPEC.test(p) ? null : 'spec-creator writes only specs/SPEC-NN-<slug>.md or <package>/specs/SPEC-NN-<slug>.md'),
  plan: (p) => (PLAN.test(p) ? null : 'implementation-planner writes only plans/PLAN-NN-<slug>.md or <package>/plans/PLAN-NN-<slug>.md'),
  code: (p) => (SPEC_OR_PLAN(p) ? 'specs and plans are input. If one is wrong, report `Plan blocked`' : null),
  test: (p, settings) =>
    TEST_PATHS.some((rx) => rx.test(p)) || matchesAny(p, settings.testPaths)
      ? null
      : 'not a test file. A bug in the code under test is a finding: report it. (Other test folders: "testPaths" in the settings file.)',
  docs: (p) => {
    if (!p.endsWith('.md')) return 'doc-writer writes only Markdown (*.md)';
    for (const [rx, why] of DOC_DENY) if (rx.test(p)) return why;
    return null;
  },
};

/** Real path of a file that may not exist yet: resolve its nearest existing parent. */
export function realTarget(abs) {
  let dir = abs;
  const tail = [];
  while (!existsSync(dir)) {
    const parent = dirname(dir);
    if (parent === dir) break;
    tail.unshift(relative(parent, dir));
    dir = parent;
  }
  return resolve(realpathSync(dir), ...tail);
}

/** True if the file is committed. If git fails, true: the file is then protected. */
function isCommitted(root, lower) {
  try {
    const out = execFileSync('git', ['ls-tree', '-r', '--name-only', '-z', 'HEAD'], {
      cwd: root,
      encoding: 'utf8',
      maxBuffer: 64 * 1024 * 1024,
      stdio: ['ignore', 'pipe', 'ignore'],
    });
    return out.split('\0').some((p) => p.toLowerCase() === lower);
  } catch {
    return true;
  }
}

/** Returns null if an agent with this kind of write access may write the file, else a reason. */
export function checkWrite(kind, filePath, { root, cwd, settings }) {
  if (typeof filePath !== 'string' || !filePath.trim()) return 'no file path';
  const realRoot = realpathSync(root);
  const rel = relative(realRoot, realTarget(resolve(cwd ?? root, filePath))).split('\\').join('/');
  if (!rel || rel.startsWith('..') || isAbsolute(rel)) return `${filePath} is outside the project folder`;
  // macOS and Windows ignore the case of file names, so match on lower case.
  const lower = rel.toLowerCase();
  const secret = secretWordReason(rel);
  if (secret) return `${rel}: ${secret}`;
  for (const [rx, why] of DENY) if (rx.test(lower)) return `${rel}: ${why}`;
  if (matchesAny(rel, settings.protected)) return `${rel}: the project protects this path ("protected" in the settings file)`;
  if (matchesAny(rel, settings.appendOnly) && isCommitted(realRoot, lower)) {
    return `${rel}: the project allows only new files here ("appendOnly" in the settings file)`;
  }
  const own = WRITES[kind](lower, settings);
  return own ? `${rel}: ${own}` : null;
}

// Tests for shared/agent-guard, through the real hook command of each plugin.
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { availableParallelism, tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const PLUGINS = fileURLToPath(new URL('../plugins', import.meta.url));
let root;
const settingsFile = () => join(root, '.claude', 'engineering-plugins.json');
const SETTINGS = {
  packages: {
    api: { typecheck: 'pnpm typecheck', test: 'pnpm test', testFile: 'pnpm exec vitest run', generate: ['pnpm db:generate'] },
    '.': { test: 'npm test' },
  },
  protected: ['vendor/clones/**'],
  appendOnly: ['api/migrations/**'],
  testPaths: ['flows/*.json'],
};

before(() => {
  root = realpathSync(mkdtempSync(join(tmpdir(), 'guard-')));
  const put = (path, text = 'x\n') => {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), text);
  };
  put('api/src/a.ts');
  put('api/migrations/0001.sql');
  put('vendor/clones/r/x.ts');
  put('.claude/engineering-plugins.json', JSON.stringify(SETTINGS));
  symlinkSync(tmpdir(), join(root, 'outside'));
  const git = (...args) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.com', '-c', 'commit.gpgsign=false', ...args], { cwd: root });
  git('init', '-q');
  git('add', '.');
  git('commit', '-qm', 'init');
});
after(() => rmSync(root, { recursive: true, force: true }));

/** Runs the PreToolUse command from hooks.json. Returns the exit code and stderr. */
function call(agent, tool, input, { cwd = root, plugins = PLUGINS, plugin = agent?.split(':')[0] ?? 'sdd-engineering', projectDir = root } = {}) {
  const pluginRoot = join(plugins, plugin);
  const { command } = JSON.parse(readFileSync(join(pluginRoot, 'hooks', 'hooks.json'), 'utf8')).hooks.PreToolUse[0].hooks[0];
  return new Promise((resolve, reject) => {
    const child = spawn('sh', ['-c', command], {
      env: { ...process.env, CLAUDE_PLUGIN_ROOT: pluginRoot, CLAUDE_PROJECT_DIR: projectDir },
      stdio: ['pipe', 'ignore', 'pipe'],
    });
    let stderr = '';
    child.stderr.on('data', (d) => (stderr += d));
    child.on('error', reject);
    child.on('close', (status) => resolve({ status, stderr }));
    child.stdin.end(JSON.stringify({ hook_event_name: 'PreToolUse', agent_type: agent, tool_name: tool, tool_input: input, cwd }));
  });
}

// Each check starts a process. `allowed` and `blocked` add checks to a list,
// and `run` starts them a few at a time.
let checks = [];
const allowed = (agent, tool, input, opts) => checks.push(async () => {
  const r = await call(agent, tool, input, opts);
  assert.equal(r.status, 0, `${agent} ${tool} ${JSON.stringify(input)} should pass: ${r.stderr}`);
});
const blocked = (agent, tool, input, pattern = /./, opts) => checks.push(async () => {
  const r = await call(agent, tool, input, opts);
  assert.equal(r.status, 2, `${agent} ${tool} ${JSON.stringify(input)} should be blocked`);
  assert.match(r.stderr, pattern);
});
async function run() {
  const list = checks;
  checks = [];
  assert.ok(list.length);
  const worker = async () => {
    for (let c = list.shift(); c; c = list.shift()) await c();
  };
  await Promise.all(Array.from({ length: Math.max(2, Math.floor(availableParallelism() / 2)) }, worker));
}
const bash = (command) => ({ command });
const file = (path) => ({ file_path: join(root, path) });
const S = 'sdd-engineering:';
const script = (name) => join(PLUGINS, 'sdd-engineering', 'scripts', name);
const ALL = ['research-tools:researcher', 'architecture-review:architecture-reviewer', ...['spec-creator', 'implementation-planner', 'implementer', 'test-writer', 'plan-verifier', 'doc-writer'].map((a) => S + a)];

test('the main session and agents of other plugins are never blocked', async () => {
  for (const plugin of ['research-tools', 'architecture-review', 'sdd-engineering']) {
    for (const agent of [undefined, 'general-purpose', 'other:implementer', 'sdd-engineering-x:implementer']) {
      allowed(agent, 'Bash', bash('rm -rf build > log'), { plugin });
      allowed(agent, 'Write', file('package.json'), { plugin });
    }
  }
  await run();
});

test('every agent has a profile, and an unknown agent of the plugin is blocked', async () => {
  for (const agent of ALL) allowed(agent, 'Bash', bash('git status --short'));
  blocked(`${S}new-agent`, 'Bash', bash('git status'), /no guard profile/);
  await run();
});

test('Bash: every agent is limited to reading', async () => {
  for (const agent of ALL) {
    for (const c of ["git grep -n -e 'a|b' -- api", 'git log --oneline -5 | head -3', 'cd api && ls', 'git diff main...HEAD 2>/dev/null']) allowed(agent, 'Bash', bash(c));
    for (const c of ['echo x > a', 'git commit -m x', 'git push', 'rm a', 'npm install x', 'cat a', 'echo $HOME', 'git -c core.pager=x log', 'ls ../', 'ls outside', 'curl example.com', 'node -e 1', 'head .env', 'git show HEAD:.env', 'ls ~/.ssh', 'git branch new']) blocked(agent, 'Bash', bash(c));
  }
  await run();
});

test('git by its full path has the same rules', async () => {
  const git = '/opt/homebrew/bin/git';
  for (const agent of ALL) {
    allowed(agent, 'Bash', bash(`${git} diff --name-only main...HEAD | head -5`));
    for (const c of [`${git} commit -m x`, `${git} log --show-signature`, `${git} show HEAD:.env`, '/tmp/git status', `${root}/git status`, 'ls /usr/bin/git']) blocked(agent, 'Bash', bash(c));
  }
  await run();
});

test('protected paths of the project are blocked for Bash and for writes', async () => {
  for (const c of ['ls vendor/clones', 'cd vendor/clones', 'git show HEAD:vendor/clones/r/x.ts', 'head vendor/clones/r/x.ts']) blocked('research-tools:researcher', 'Bash', bash(c), /protects/);
  blocked(`${S}implementer`, 'Write', file('vendor/clones/r/x.ts'), /protects/);
  await run();
});

test('test commands come from the settings file', async () => {
  for (const a of ['implementer', 'test-writer', 'plan-verifier']) {
    for (const c of ['npm test', 'cd api && pnpm typecheck && pnpm test 2>&1 | tail -20', "cd api && pnpm exec vitest run src/a --exclude '**/*.it.test.ts' --reporter dot"]) allowed(S + a, 'Bash', bash(c));
    for (const c of ['pnpm test', 'cd api && pnpm test --config x', 'cd api && pnpm exec vitest run --config x', 'cd api && pnpm exec vitest run --reporter ./evil.mjs', 'cd api && pnpm add x', 'npx vitest']) blocked(S + a, 'Bash', bash(c));
  }
  allowed(`${S}implementer`, 'Bash', bash('cd api && pnpm db:generate'));
  blocked(`${S}test-writer`, 'Bash', bash('cd api && pnpm db:generate'));
  blocked(`${S}spec-creator`, 'Bash', bash('npm test'));
  await run();
});

test('only the plugin scripts of the profile may run', async () => {
  allowed(`${S}implementer`, 'Bash', bash(`node "${script('route-files.mjs')}" api/src/a.ts`));
  allowed(`${S}implementation-planner`, 'Bash', bash(`node "${script('check-plan.mjs')}" plans/PLAN-01-a.md --draft`));
  blocked(`${S}implementer`, 'Bash', bash(`node "${script('check-plan.mjs')}" plans/PLAN-01-a.md`));
  blocked(`${S}implementer`, 'Bash', bash(`node --import ./x.mjs "${script('route-files.mjs')}" a`));
  blocked(`${S}implementer`, 'Bash', bash('node api/src/a.ts'));
  await run();
});

test('writes: each agent writes only its own kind of file', async () => {
  const cases = {
    'specs/SPEC-01-a.md': 'spec-creator',
    'api/specs/SPEC-12-a-b.md': 'spec-creator',
    'plans/PLAN-01-a.md': 'implementation-planner',
    'api/src/new.ts': 'implementer',
    'api/migrations/0002.sql': 'implementer',
  };
  for (const [path, owner] of Object.entries(cases)) {
    for (const a of ['spec-creator', 'implementation-planner', 'implementer', 'test-writer', 'doc-writer', 'plan-verifier']) {
      (a === owner ? allowed : blocked)(S + a, 'Write', file(path));
    }
  }
  for (const path of ['api/src/a.test.ts', 'tests/x.py', 'pkg/a_test.go', 'flows/a.json']) allowed(`${S}test-writer`, 'Write', file(path));
  for (const path of ['README.md', 'docs/a.md']) allowed(`${S}doc-writer`, 'Edit', file(path));
  for (const path of ['INSIGHTS.md', 'api/src/a.ts']) blocked(`${S}doc-writer`, 'Edit', file(path));
  for (const agent of ['research-tools:researcher', 'architecture-review:architecture-reviewer', `${S}plan-verifier`]) blocked(agent, 'Write', file('a.md'), /read-only/);
  await run();
});

test('writes: shared rules for every writing agent', async () => {
  for (const path of ['.env', 'api/.env.local', '.claude/settings.json', '.Claude/settings.json', '.github/workflows/a.yml', 'package.json', 'api/pnpm-lock.yaml', 'AGENTS.md', '.git/config', 'outside/x.ts', '../x.ts', 'docker-compose.yml', 'api/migrations/0001.sql']) {
    blocked(`${S}implementer`, 'Write', file(path));
  }
  allowed(`${S}implementer`, 'Write', file('api/.env.example'));
  blocked(`${S}implementer`, 'NotebookEdit', { notebook_path: join(root, '.claude/a.ipynb') });
  blocked(`${S}implementer`, 'Write', {}, /no file path/);
  await run();
});

test('only the spec and plan agents may start an agent, and only the researcher', async () => {
  for (const a of ['spec-creator', 'implementation-planner']) {
    allowed(S + a, 'Agent', { subagent_type: 'research-tools:researcher' });
    blocked(S + a, 'Agent', { subagent_type: 'general-purpose' });
    blocked(S + a, 'Task', {});
  }
  blocked(`${S}implementer`, 'Agent', { subagent_type: 'research-tools:researcher' });
  await run();
});

test('a wrong settings file blocks the agent and says why', async () => {
  const good = readFileSync(settingsFile(), 'utf8');
  try {
    for (const [text, why] of [['{', /not valid JSON/], ['{"packages":{"api":{"test":"a && b"}}}', /one command/], ['{"protected":"x"}', /must be a list/]]) {
      writeFileSync(settingsFile(), text);
      blocked(`${S}implementer`, 'Bash', bash('git status'), why);
      allowed(undefined, 'Bash', bash('git status'));
      await run();
    }
  } finally {
    writeFileSync(settingsFile(), good);
  }
});

test('a broken plugin copy blocks its own agent, not the main session', async () => {
  const plugins = mkdtempSync(join(tmpdir(), 'plugins-'));
  try {
    cpSync(join(PLUGINS, 'research-tools'), join(plugins, 'research-tools'), { recursive: true });
    rmSync(join(plugins, 'research-tools', 'scripts', 'agent-guard', 'bash-policy.mjs'));
    blocked('research-tools:researcher', 'Bash', bash('git status'), /guard error/, { plugins });
    allowed(undefined, 'Bash', bash('git status'), { plugins, plugin: 'research-tools' });
    await run();
  } finally {
    rmSync(plugins, { recursive: true, force: true });
  }
});

test('in a worktree of the project, the worktree is the root', async () => {
  const tree = `${root}-tree`;
  execFileSync('git', ['worktree', 'add', '-q', '--detach', tree], { cwd: root });
  try {
    allowed(`${S}implementer`, 'Write', { file_path: join(tree, 'api/src/b.ts') }, { cwd: tree });
    allowed(`${S}implementer`, 'Bash', bash('cd api && pnpm test'), { cwd: tree });
    blocked(`${S}implementer`, 'Write', { file_path: join(root, 'api/src/b.ts') }, /outside/, { cwd: tree });
    await run();
  } finally {
    execFileSync('git', ['worktree', 'remove', '--force', tree], { cwd: root });
  }
});

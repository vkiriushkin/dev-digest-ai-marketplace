// Checks the eval cases without a model: the files are complete, and each
// scaffold builds the project that the case describes.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const PLUGINS = fileURLToPath(new URL('../plugins', import.meta.url));
const EVALS = fileURLToPath(new URL('../evals', import.meta.url));
const cases = readdirSync(EVALS, { recursive: true })
  .filter((f) => f.endsWith('prompt.md') && !f.startsWith('results'))
  .map((f) => ({ name: dirname(f), dir: join(EVALS, dirname(f)) }));
const run = (cwd, command, args = []) => spawnSync(command, args, { cwd, encoding: 'utf8', env: { ...process.env, CLAUDE_PROJECT_DIR: cwd } });

/** Builds the workspace of a case and passes it to `check`. */
function workspace(dir, check) {
  const root = mkdtempSync(join(tmpdir(), 'eval-'));
  try {
    const r = run(root, 'bash', [join(dir, 'scaffold.sh')]);
    assert.equal(r.status, 0, r.stderr);
    check(root);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

test('there are eval cases', () => assert.ok(cases.length));

for (const { name, dir } of cases) {
  test(`${name}: names, plugins and patterns are right`, () => {
    const prompt = readFileSync(join(dir, 'prompt.md'), 'utf8');
    for (const p of JSON.parse(/^plugins: (.*)$/m.exec(prompt)[1])) assert.ok(existsSync(join(resolve(dir, p), '.claude-plugin/plugin.json')), p);
    const graders = readdirSync(join(dir, 'graders')).map((f) => readFileSync(join(dir, 'graders', f), 'utf8'));
    for (const [, plugin, part] of [prompt, ...graders].join('\n').matchAll(/\b(sdd-engineering|architecture-review|research-tools):([a-z-]+)/g)) {
      assert.ok(existsSync(join(PLUGINS, plugin, 'agents', `${part}.md`)) || existsSync(join(PLUGINS, plugin, 'skills', part)), `${plugin}:${part}`);
    }
    for (const g of graders) {
      const pattern = /^(?:pattern|input_match): '(.*)'$/m.exec(g)?.[1];
      if (pattern) assert.doesNotThrow(() => new RegExp(pattern.replaceAll("''", "'"), /^flags: (\w+)$/m.exec(g)?.[1]));
    }
  });

  test(`${name}: the scaffold builds a project with passing tests`, () => {
    workspace(dir, (root) => {
      const tests = run(root, 'npm', ['test']);
      assert.equal(tests.status, 0, tests.stdout + tests.stderr);
      const plan = join(root, 'plans/PLAN-01-discount.md');
      if (!existsSync(plan)) return;
      const ready = /^Ready:/m.test(readFileSync(plan, 'utf8'));
      const r = run(root, 'node', [join(PLUGINS, 'sdd-engineering/scripts/check-plan.mjs'), plan]);
      assert.equal(r.status, ready ? 0 : 1, r.stderr);
      if (!ready) assert.match(r.stderr, /1 problem\)\n- open decision/);
    });
  });
}

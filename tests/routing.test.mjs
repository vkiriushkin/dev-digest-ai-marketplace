// Tests for the skill routing and the skill-read check of sdd-engineering.
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DEFAULT_RULES, routeFiles, workingTreeDiffs } from '../plugins/sdd-engineering/scripts/route-files.mjs';

const PLUGINS = fileURLToPath(new URL('../plugins', import.meta.url));
const pp = (n) => `engineering-paved-path:${n}`;
let root;
const put = (path, text) => {
  mkdirSync(dirname(join(root, path)), { recursive: true });
  writeFileSync(join(root, path), text);
};

before(() => {
  root = realpathSync(mkdtempSync(join(tmpdir(), 'routing-')));
  put('web/package.json', '{"dependencies":{"react":"19"},"devDependencies":{"vitest":"3"}}');
  put('api/package.json', '{"dependencies":{"fastify":"5"}}');
  put('.claude/skills/local/SKILL.md', 'local');
  execFileSync('git', ['init', '-q'], { cwd: root });
  execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.com', '-c', 'commit.gpgsign=false', 'commit', '-qm', 'i', '--allow-empty'], { cwd: root });
});
after(() => rmSync(root, { recursive: true, force: true }));

test('every skill of the default rules exists in the plugin', () => {
  for (const s of new Set(DEFAULT_RULES.flatMap((r) => r.skills))) {
    const [plugin, skill] = s.split(':');
    assert.ok(existsSync(join(PLUGINS, plugin, 'skills', skill, 'SKILL.md')), s);
  }
});

test('rules look at the path and at the nearest package.json', () => {
  const of = (path) => routeFiles(root, [path]).files[0];
  assert.deepEqual(of('web/src/List.tsx').skills, ['frontend-ui-architecture', 'react-best-practices', 'security'].map(pp));
  assert.deepEqual(of('web/src/List.test.tsx').skills, [pp('react-testing-library')]);
  assert.deepEqual(of('api/src/orders/routes.ts').skills, ['fastify-best-practices', 'onion-architecture', 'security'].map(pp));
  assert.deepEqual(of('api/src/x.test.ts').skills, []);
  assert.deepEqual(of('main.py').skills, []);
  assert.deepEqual(of('api/src/a.ts').conditional, ['typescript-expert', 'zod'].map(pp));
});

test('with a diff, conditions are decided', () => {
  const diffs = new Map([['api/src/a.ts', "+++ b/a.ts\n+import { z } from 'zod';"], ['a.md', '+text']]);
  const { files } = routeFiles(root, ['api/src/a.ts', 'a.md'], { diffs });
  assert.deepEqual(files[0], { path: 'api/src/a.ts', skills: ['security', 'zod'].map(pp), conditional: [] });
  assert.deepEqual(files[1].skills, []);
});

test('project rules are added, and defaults can be turned off', () => {
  put('.claude/engineering-plugins.json', '{"defaultRouting":false,"routing":[{"files":["**/*.py"],"skills":["local"]}]}');
  try {
    const r = routeFiles(root, ['a.py', 'web/src/List.tsx']);
    assert.deepEqual(r.files.map((f) => f.skills), [['local'], []]);
    assert.match(r.skills.local, /^[0-9a-f]{12}$/);
  } finally {
    rmSync(join(root, '.claude/engineering-plugins.json'));
  }
});

test('the skill-read check stops an agent until it loaded the routed skills', () => {
  put('web/src/New.test.tsx', 'x');
  assert.ok(workingTreeDiffs(root).has('web/src/New.test.tsx'));
  const transcript = join(root, 't.jsonl');
  const { command } = JSON.parse(readFileSync(join(PLUGINS, 'sdd-engineering', 'hooks', 'hooks.json'), 'utf8')).hooks.SubagentStop[0].hooks[0];
  const use = (id, name, input) => ({ type: 'assistant', message: { content: [{ type: 'tool_use', id, name, input }] } });
  const stop = (entries, extra = {}) => {
    writeFileSync(transcript, entries.map((e) => JSON.stringify(e)).join('\n'));
    return spawnSync('sh', ['-c', command], {
      encoding: 'utf8',
      env: { ...process.env, CLAUDE_PLUGIN_ROOT: join(PLUGINS, 'sdd-engineering'), CLAUDE_PROJECT_DIR: root },
      input: JSON.stringify({ cwd: root, agent_transcript_path: transcript, ...extra }),
    });
  };
  const write = use('1', 'Write', { file_path: join(root, 'web/src/New.test.tsx') });
  const skill = use('2', 'Skill', { skill: pp('react-testing-library') });
  const failed = { type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: '2', is_error: true }] } };

  const r = stop([write]);
  assert.equal(r.status, 2);
  assert.match(r.stderr, /react-testing-library \(for web\/src\/New\.test\.tsx\)/);
  assert.equal(stop([write, skill]).status, 0);
  assert.equal(stop([write, skill, failed]).status, 2);
  assert.equal(stop([]).status, 0);
  assert.equal(stop([write], { stop_hook_active: true }).status, 0);
  assert.equal(stop([write], { agent_transcript_path: null }).status, 2);
});

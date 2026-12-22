import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { checkFiles, checkVersions, isEnvFile } from './check.mjs';

function write(root, path, content) {
  mkdirSync(dirname(join(root, path)), { recursive: true });
  writeFileSync(join(root, path), typeof content === 'string' ? content : JSON.stringify(content));
}

/** A valid marketplace with one plugin, "demo". */
function marketplace(t, entry = {}) {
  const root = mkdtempSync(join(tmpdir(), 'marketplace-'));
  t.after(() => rmSync(root, { recursive: true }));
  write(root, '.claude-plugin/marketplace.json', {
    plugins: [{ name: 'demo', source: './plugins/demo', ...entry }],
  });
  write(root, 'plugins/demo/.claude-plugin/plugin.json', { name: 'demo', version: '1.9.0' });
  write(root, 'plugins/demo/README.md', '# demo');
  write(root, 'plugins/demo/CHANGELOG.md', '# Changelog\n\n## 1.9.0 (2026-01-01)\n');
  write(root, 'plugins/demo/agents/reviewer.md', '---\nname: reviewer\n---\nhooks: in the body are fine\n');
  return root;
}

test('accepts a valid marketplace', (t) => {
  assert.deepEqual(checkFiles(marketplace(t)), []);
});

test('rejects agent fields that Claude Code ignores', (t) => {
  const root = marketplace(t);
  write(root, 'plugins/demo/agents/review/a.md', '---\nname: a\nhooks:\n  Stop: []\npermissionMode: plan\n---\n');
  const errors = checkFiles(root);
  assert.equal(errors.length, 2);
  assert.match(errors[0], /"hooks" does nothing/);
  assert.match(errors[1], /"permissionMode" does nothing/);
});

test('rejects a version in the catalog', (t) => {
  assert.match(checkFiles(marketplace(t, { version: '1.9.0' })).join(), /remove "version"/);
});

test('rejects a missing folder and an unlisted plugin', (t) => {
  const errors = checkFiles(marketplace(t, { name: 'other', source: './plugins/other' })).join();
  assert.match(errors, /plugins\/other does not exist/);
  assert.match(errors, /demo: not listed/);
});

test('rejects a different name in plugin.json', (t) => {
  const root = marketplace(t);
  write(root, 'plugins/demo/.claude-plugin/plugin.json', { name: 'demo2', version: '1.9.0' });
  assert.match(checkFiles(root).join(), /has the name "demo2"/);
});

test('accepts a planned plugin only outside the catalog', (t) => {
  const root = marketplace(t);
  write(root, 'plugins/later/README.md', '# later\n\nStatus: planned\n');
  assert.deepEqual(checkFiles(root), []);

  write(root, 'plugins/later/README.md', '# later\n');
  assert.match(checkFiles(root).join(), /later: .*plugin\.json is missing/);

  write(root, 'plugins/demo/README.md', '# demo\n\nStatus: planned\n');
  assert.match(checkFiles(root).join(), /demo: has a manifest, so remove/);
});

test('rejects a listed plugin without a manifest', (t) => {
  const root = marketplace(t);
  rmSync(join(root, 'plugins/demo/.claude-plugin'), { recursive: true });
  write(root, 'plugins/demo/README.md', '# demo\n\nStatus: planned\n');
  assert.match(checkFiles(root).join(), /plugin\.json is missing/);
});

test('rejects secrets and absolute home paths', (t) => {
  const root = marketplace(t);
  write(root, 'plugins/demo/scripts/a.sh', `ok\nTOKEN=ghp_${'a'.repeat(36)}\ncat /Users/someone/file\n`);
  const errors = checkFiles(root).sort();
  assert.equal(errors.length, 2);
  assert.match(errors[0], /a\.sh:2: contains a GitHub token/);
  assert.match(errors[1], /a\.sh:3: contains an absolute home path/);
});

test('rejects names of one project, but not the marketplace name', (t) => {
  const root = marketplace(t);
  write(root, 'plugins/demo/README.md', 'claude plugin install demo@dev-digest-ai-marketplace\n');
  assert.deepEqual(checkFiles(root), []);
  write(root, 'plugins/demo/README.md', 'ok\nimport from @devdigest/shared\n');
  assert.match(checkFiles(root).join(), /README\.md:2: names one project/);
});

test('the notices can name the source project, but cannot hold a secret', (t) => {
  const root = marketplace(t);
  write(root, 'plugins/demo/THIRD-PARTY-NOTICES.md', 'From https://github.com/someone/dev-digest\n');
  assert.deepEqual(checkFiles(root), []);
  write(root, 'plugins/demo/THIRD-PARTY-NOTICES.md', `ghp_${'a'.repeat(36)}\n`);
  assert.match(checkFiles(root).join(), /THIRD-PARTY-NOTICES\.md:1: contains/);
});

test('rejects skills and commands that approve their own tools', (t) => {
  const root = marketplace(t);
  write(root, 'plugins/demo/skills/a/SKILL.md', '---\nname: a\n---\nallowed-tools: in the body is fine\n');
  assert.deepEqual(checkFiles(root), []);
  write(root, 'plugins/demo/skills/a/SKILL.md', '---\nname: a\nallowed-tools: Bash\n---\n');
  write(root, 'plugins/demo/commands/b.md', '---\nallowed-tools:\n  - Write\n---\n');
  assert.equal(checkFiles(root).filter((e) => e.includes('remove "allowed-tools"')).length, 2);
});

test('requires a changelog section for the version', (t) => {
  const root = marketplace(t);
  write(root, 'plugins/demo/CHANGELOG.md', '# Changelog\n\n## 1.9.01\n');
  assert.match(checkFiles(root).join(), /no section "## 1\.9\.0"/);
  rmSync(join(root, 'plugins/demo/CHANGELOG.md'));
  assert.match(checkFiles(root).join(), /CHANGELOG\.md is missing/);
});

test('requires guard copies to be equal to the source', (t) => {
  const root = marketplace(t);
  write(root, 'shared/agent-guard/guard.mjs', 'a');
  assert.deepEqual(checkFiles(root), []);
  write(root, 'plugins/demo/scripts/agent-guard/guard.mjs', 'a');
  assert.deepEqual(checkFiles(root), []);
  write(root, 'plugins/demo/scripts/agent-guard/extra.mjs', 'a');
  write(root, 'plugins/demo/scripts/agent-guard/guard.mjs', 'b');
  assert.equal(checkFiles(root).filter((e) => e.includes('differs from')).length, 2);
});

// No real .env files here: the Claude Code sandbox can block access to them.
test('knows .env files by name', () => {
  assert.deepEqual(['.env', '.env.local', '.env.example', 'a.env.md'].map(isEnvFile), [true, true, false, false]);
});

test('rejects a dependency outside the marketplace', (t) => {
  const root = marketplace(t);
  const manifest = { name: 'demo', version: '1.9.0', dependencies: ['demo', 'nope', { name: 'demo', marketplace: 'x' }] };
  write(root, 'plugins/demo/.claude-plugin/plugin.json', manifest);
  assert.equal(checkFiles(root).filter((e) => e.includes('is not in this marketplace')).length, 2);
});

test('requires a higher version when a plugin changes', (t) => {
  const root = marketplace(t);
  const config = ['user.name=t', 'user.email=t@example.com', 'commit.gpgsign=false'].flatMap((c) => ['-c', c]);
  const git = (...args) => execFileSync('git', [...config, ...args], { cwd: root });
  git('init', '-q');
  git('add', '.');
  git('commit', '-qm', 'init');
  assert.deepEqual(checkVersions(root, 'HEAD'), []);

  write(root, 'plugins/demo/skills/new/SKILL.md', 'new');
  assert.match(checkVersions(root, 'HEAD').join(), /increase "version"/);

  write(root, 'plugins/demo/.claude-plugin/plugin.json', { name: 'demo', version: '1.8.9' });
  assert.match(checkVersions(root, 'HEAD').join(), /increase "version"/);

  write(root, 'plugins/demo/.claude-plugin/plugin.json', { name: 'demo', version: '1.10.0' });
  assert.deepEqual(checkVersions(root, 'HEAD'), []);
});

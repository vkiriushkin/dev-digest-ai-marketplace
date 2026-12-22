import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { buildIndex } from './build-index.mjs';

const SCRIPT = fileURLToPath(new URL('./build-index.mjs', import.meta.url));
const SAMPLE = fileURLToPath(new URL('../site/fixtures/marketplace', import.meta.url));
const GITHUB = 'https://github.com/vkiriushkin/dev-digest-ai-marketplace';
const CHANGELOG = '# Changelog\n\n## 1.0.0\n';

const sample = buildIndex(SAMPLE);
const json = (files, name) => JSON.parse(files.get(name) ?? assert.fail(`no file ${name}`));
const artifacts = (files, plugin) => json(files, 'data/catalog.json').artifacts.filter((a) => a.plugin === plugin);
const detail = (files, path) => json(files, `data/${path}.json`);

function write(root, path, content) {
  mkdirSync(dirname(join(root, path)), { recursive: true });
  writeFileSync(join(root, path), typeof content === 'string' ? content : JSON.stringify(content));
}

/** A marketplace with one plugin, "demo". `files` are paths in its folder. */
function marketplace(t, { manifest = {}, entry = {}, files = {} } = {}) {
  const root = mkdtempSync(join(tmpdir(), 'catalog-'));
  t.after(() => rmSync(root, { recursive: true }));
  write(root, '.claude-plugin/marketplace.json', {
    name: 'test',
    plugins: [{ name: 'demo', source: './plugins/demo', ...entry }],
  });
  write(root, 'plugins/demo/.claude-plugin/plugin.json', { name: 'demo', version: '1.0.0', ...manifest });
  write(root, 'plugins/demo/README.md', '# demo');
  write(root, 'plugins/demo/CHANGELOG.md', CHANGELOG);
  for (const [path, content] of Object.entries(files)) write(root, `plugins/demo/${path}`, content);
  return root;
}

const demo = (t, options) => detail(buildIndex(marketplace(t, options)), 'plugins/demo');
const names = (plugin, type) => plugin.components.filter((c) => c.type === type).map((c) => c.name);

// ---------- AC-1

test('AC-1: a plugin with two skills and one of each other component gives seven artifacts', () => {
  assert.deepEqual(
    artifacts(sample, 'complete-tools').map((a) => [a.type, a.name, a.path]),
    [
      ['plugin', 'complete-tools', 'plugins/complete-tools'],
      ['skill', 'naming-rules', 'plugins/complete-tools/skills/naming-rules'],
      ['skill', 'table-design', 'plugins/complete-tools/skills/table-design'],
      ['command', 'release-notes', 'plugins/complete-tools/commands/release-notes'],
      ['agent', 'schema-reviewer', 'plugins/complete-tools/agents/schema-reviewer'],
      ['hooks', 'complete-tools hooks', 'plugins/complete-tools/hooks'],
      ['mcp', 'table-info', 'plugins/complete-tools/mcp/table-info'],
    ],
  );
});

test('AC-1: a planned plugin that is not in the catalog gives no artifact', (t) => {
  const root = marketplace(t);
  write(root, 'plugins/later/README.md', '# later\n\nStatus: planned\n');
  write(root, 'plugins/later/skills/a/SKILL.md', '---\nname: a\n---\n');
  assert.deepEqual(json(buildIndex(root), 'data/catalog.json').artifacts.map((a) => a.name), ['demo']);
});

test('AC-1: an empty marketplace gives an empty catalog', (t) => {
  const root = marketplace(t);
  rmSync(join(root, 'plugins'), { recursive: true });
  write(root, '.claude-plugin/marketplace.json', { name: 'test', plugins: [] });
  const files = buildIndex(root);
  assert.deepEqual([...files.keys()], ['data/catalog.json', 'data/words.txt']);
  assert.deepEqual(json(files, 'data/catalog.json').artifacts, []);
  assert.equal(files.get('data/words.txt'), '');
});

test('AC-1: a plugin from another repository gives only its card, and does not claim to do nothing', (t) => {
  const source = { source: 'github', repo: 'someone/tools' };
  const root = marketplace(t, { entry: { source } });
  rmSync(join(root, 'plugins'), { recursive: true });
  const files = buildIndex(root);
  assert.equal(artifacts(files, 'demo').length, 1);
  const plugin = detail(files, 'plugins/demo');
  assert.deepEqual(plugin.facts.otherParts, [{ kind: 'external-source', name: JSON.stringify(source) }]);
  assert.equal(plugin.source, `${GITHUB}/blob/main/.claude-plugin/marketplace.json`);
});

test('AC-1: "skills" in the manifest adds to the default folder', (t) => {
  const files = {
    'skills/one/SKILL.md': '',
    'skills/one/references/SKILL.md': 'not a skill: too deep',
    'more/two/SKILL.md': '---\nname: demo:second\n---\n',
    'three/SKILL.md': '',
  };
  const plugin = demo(t, { manifest: { skills: ['./more/', './three', './skills'] }, files });
  assert.deepEqual(names(plugin, 'skill'), ['one', 'second', 'three']);
});

test('AC-1: one SKILL.md in the plugin folder is a skill, but not next to a skills folder', (t) => {
  assert.deepEqual(names(demo(t, { files: { 'SKILL.md': 'text' } }), 'skill'), ['demo']);
  assert.deepEqual(names(demo(t, { files: { 'SKILL.md': 'text', 'skills/a/SKILL.md': '' } }), 'skill'), ['a']);
  assert.deepEqual(names(demo(t, { manifest: { skills: '.' }, files: { 'SKILL.md': '---\nname: x\n---' } }), 'skill'), ['x']);
});

test('AC-1: a subfolder is part of the name of a command or an agent', (t) => {
  const files = {
    'commands/db/migrate.md': '',
    'commands/db/old.md': '---\nname: new\n---\n',
    'agents/review/security.md': '---\nname: audit\n---\n',
  };
  const plugin = demo(t, { files });
  assert.deepEqual(names(plugin, 'command'), ['db:migrate', 'db:new']);
  assert.deepEqual(names(plugin, 'agent'), ['review:audit']);
  assert.equal(plugin.components.at(-1).path, 'plugins/demo/agents/review-audit');
});

test('AC-1: "commands" and "agents" in the manifest replace the default folder', (t) => {
  const files = { 'commands/a.md': '', 'extra/b.md': '', 'agents/c.md': '', 'custom/review/d.md': '' };
  const plugin = demo(t, { manifest: { commands: './extra/', agents: ['./custom/review/d.md'] }, files });
  assert.deepEqual(names(plugin, 'command'), ['b']);
  assert.deepEqual(names(plugin, 'agent'), ['d']);
});

test('AC-1: "commands" can be an object with a file or a text', (t) => {
  const commands = {
    status: { source: './commands/status.md', description: 'From the manifest' },
    about: { content: 'Explain the plugin.' },
  };
  const files = buildIndex(marketplace(t, { manifest: { commands }, files: { 'commands/status.md': 'Show it.' } }));
  const status = detail(files, 'plugins/demo/commands/status');
  assert.equal(status.description, 'From the manifest');
  assert.equal(status.fullText, 'Show it.');
  const about = detail(files, 'plugins/demo/commands/about');
  assert.equal(about.fullText, 'Explain the plugin.');
  assert.equal(about.source, `${GITHUB}/blob/main/plugins/demo/.claude-plugin/plugin.json`);
});

test('AC-1: hooks and MCP servers of the manifest merge with the default files', (t) => {
  const hook = (command) => [{ hooks: [{ type: 'command', command }] }];
  const manifest = {
    hooks: ['./more/hooks.json', './hooks/hooks.json', { Stop: hook('inline') }],
    mcpServers: [{ two: { command: 'new' } }, './servers/db.mcpb', 'https://example.com/files/remote.dxt'],
  };
  const files = {
    'hooks/hooks.json': { hooks: { Stop: hook('default') } },
    'more/hooks.json': { hooks: { SessionStart: hook('extra') } },
    '.mcp.json': { one: { command: 'one' }, two: { command: 'old' } }, // the "mcpServers" key is optional
    'servers/db.mcpb': 'package',
  };
  const built = buildIndex(marketplace(t, { manifest, files }));
  const plugin = detail(built, 'plugins/demo');
  assert.deepEqual(plugin.facts.hooks.map((h) => [h.event, h.value]), [
    ['Stop', 'default'],
    ['SessionStart', 'extra'],
    ['Stop', 'inline'],
  ]);
  assert.deepEqual(names(plugin, 'hooks'), ['demo hooks']);
  assert.deepEqual(JSON.parse(detail(built, 'plugins/demo/hooks').fullText).hooks.Stop, [
    ...hook('default'),
    ...hook('inline'),
  ]);
  assert.deepEqual(plugin.facts.mcpServers, [
    { name: 'one', kind: 'command', value: 'one' },
    { name: 'two', kind: 'command', value: 'new' },
    { name: 'db.mcpb', kind: 'bundle', value: 'servers/db.mcpb' },
    { name: 'remote.dxt', kind: 'bundle', value: 'https://example.com/files/remote.dxt' },
  ]);
  assert.deepEqual(names(plugin, 'mcp'), ['one', 'two', 'db.mcpb', 'remote.dxt']);
});

test('AC-1: components in the marketplace entry are an error', (t) => {
  const root = marketplace(t, { entry: { skills: './skills', dependencies: ['demo'] } });
  assert.throws(() => buildIndex(root), /marketplace\.json: "demo" has "skills", "dependencies": put them in plugin\.json/);
});

test('AC-1: two artifacts with one address are an error', (t) => {
  const files = { 'skills/a/SKILL.md': '---\nname: Same Name\n---', 'skills/b/SKILL.md': '---\nname: same-name\n---' };
  assert.throws(() => buildIndex(marketplace(t, { files })), (error) => {
    assert.match(error.message, /plugins\/demo\/skills\/same-name: two artifacts have this address/);
    assert.match(error.message, /skills\/a\/SKILL\.md.*skills\/b\/SKILL\.md/);
    return true;
  });
});

test('AC-1: a name cannot leave the folder of the plugin', (t) => {
  const built = (name) => buildIndex(marketplace(t, { files: { 'skills/a/SKILL.md': `---\nname: "${name}"\n---` } }));
  assert.throws(() => built('..'), /skills\/a\/SKILL\.md: the name "\.\." needs a letter/);
  assert.ok(built('../../x').has('data/plugins/demo/skills/..-..-x.json'));
});

// ---------- Texts and links

test('AC-1: edge cases: one skill name in two plugins, no description, no category', () => {
  const same = json(sample, 'data/catalog.json').artifacts.filter((a) => a.name === 'table-design');
  assert.deepEqual(same.map((a) => a.path), [
    'plugins/complete-tools/skills/table-design',
    'plugins/needs-others/skills/table-design',
  ]);
  const [plugin, skill] = artifacts(sample, 'simple-skill');
  assert.equal('category' in plugin, false);
  assert.equal('description' in skill, false);
});

test('AC-1: a component has the keywords and the category of its plugin', () => {
  for (const artifact of artifacts(sample, 'complete-tools')) {
    assert.deepEqual(artifact.keywords, ['database', 'schema', 'warehouse']); // "schema" is there twice, shown once
    assert.equal(artifact.category, 'database');
  }
});

test('AC-1: the description of a plugin comes from the entry, or else from plugin.json', (t) => {
  const manifest = { description: 'manifest' };
  assert.equal(demo(t, { manifest, entry: { description: 'entry' } }).description, 'entry');
  assert.equal(demo(t, { manifest }).description, 'manifest');
});

test('AC-1: the full text has no frontmatter, and hooks and MCP servers are JSON', () => {
  const text = (path) => detail(sample, `plugins/complete-tools/${path}`);
  assert.match(text('skills/table-design').fullText, /^# Table design\n/);
  assert.match(detail(sample, 'plugins/complete-tools').fullText, /^# complete-tools\n/);
  assert.equal(text('hooks').format, 'json');
  assert.deepEqual(Object.keys(JSON.parse(text('hooks').fullText).hooks), ['PostToolUse', 'Stop']);
  assert.equal(text('hooks').description, 'Checks a file after each change');
  assert.equal(JSON.parse(text('mcp/table-info').fullText)['table-info'].command, 'node');
});

test('AC-1: raw HTML in a text stays as it is', () => {
  assert.match(detail(sample, 'plugins/untrusted-text').fullText, /<script>.*<\/script>/);
});

test('AC-1: each data file has what the install commands need', () => {
  for (const [name] of sample) {
    if (name === 'data/words.txt') continue;
    const { schema, marketplace: marketplaceName, repository } = json(sample, name);
    assert.deepEqual([schema, marketplaceName, repository], [1, 'sample-marketplace', GITHUB.slice(19)]);
  }
});

test('AC-13: the link of a skill goes to its file, the link of a plugin to its folder', () => {
  const plugin = `${GITHUB}/tree/main/plugins/complete-tools`;
  const file = `${GITHUB}/blob/main/plugins/complete-tools`;
  assert.equal(detail(sample, 'plugins/complete-tools').source, plugin);
  assert.equal(
    detail(sample, 'plugins/complete-tools/skills/table-design').source,
    `${file}/skills/table-design/SKILL.md`,
  );
  assert.equal(detail(sample, 'plugins/complete-tools/hooks').source, `${file}/hooks/hooks.json`);
  assert.equal(detail(sample, 'plugins/complete-tools/mcp/table-info').source, `${file}/.mcp.json`);
});

test('AC-13: special characters in a file path are encoded', (t) => {
  const files = buildIndex(marketplace(t, { files: { 'skills/a #1/SKILL.md': '' } }));
  assert.equal(detail(files, 'plugins/demo/skills/a--1').source, `${GITHUB}/blob/main/plugins/demo/skills/a%20%231/SKILL.md`);
});

// ---------- AC-3

/** The command must fail, name the file, and write nothing. */
function assertBuildFails(root, message) {
  const out = join(root, 'out');
  const { status, stderr } = spawnSync(process.execPath, [SCRIPT, '--root', root, '--out', out], { encoding: 'utf8' });
  assert.match(stderr, message);
  assert.doesNotMatch(stderr, /\n\s+at /, 'a known error has no stack trace');
  assert.equal(status, 1);
  assert.equal(existsSync(out), false);
}

test('AC-3: broken files stop the build with the file path', async (t) => {
  const cases = {
    'broken plugin.json': [{ '.claude-plugin/plugin.json': '{' }, /plugins\/demo\/\.claude-plugin\/plugin\.json: is not valid JSON/],
    'broken frontmatter': [{ 'skills/a/SKILL.md': '---\ndescription: a: b\n---\n' }, /plugins\/demo\/skills\/a\/SKILL\.md: the frontmatter is not valid YAML/],
    'frontmatter without an end': [{ 'agents/a.md': '---\nname: a\n' }, /plugins\/demo\/agents\/a\.md: the frontmatter has no closing/],
    'broken hooks.json': [{ 'hooks/hooks.json': '{"hooks":' }, /plugins\/demo\/hooks\/hooks\.json: is not valid JSON/],
    'hooks without "hooks"': [{ 'hooks/hooks.json': { Stop: [] } }, /plugins\/demo\/hooks\/hooks\.json: the events must be inside "hooks"/],
    'unknown hook type': [{ 'hooks/hooks.json': { hooks: { Stop: [{ hooks: [{ type: 'new' }] }] } } }, /hooks\.json: a hook of "Stop" has the unknown type "new"/],
    'MCP server without a type': [{ '.mcp.json': { a: { url: 'https://example.com' } } }, /plugins\/demo\/\.mcp\.json: the MCP server "a" needs "command"/],
    'a skill that nobody can start': [
      { 'skills/a/SKILL.md': '---\ndisable-model-invocation: true\nuser-invocable: no\n---\n' },
      /plugins\/demo\/skills\/a\/SKILL\.md: nobody can start it/,
    ],
  };
  for (const [name, [files, message]] of Object.entries(cases)) {
    await t.test(name, (t) => assertBuildFails(marketplace(t, { files }), message));
  }
});

test('AC-3: a missing plugin folder stops the build', (t) => {
  const root = marketplace(t);
  rmSync(join(root, 'plugins/demo'), { recursive: true });
  assertBuildFails(root, /plugins\/demo does not exist/);
});

test('AC-3: a missing or broken marketplace file stops the build', (t) => {
  const root = marketplace(t);
  write(root, '.claude-plugin/marketplace.json', '{');
  assertBuildFails(root, /\.claude-plugin\/marketplace\.json: is not valid JSON/);
  rmSync(join(root, '.claude-plugin'), { recursive: true });
  assertBuildFails(root, /\.claude-plugin\/marketplace\.json: does not exist/);
});

test('AC-3: a wrong path in the manifest stops the build', (t) => {
  const build = (manifest) => () => buildIndex(marketplace(t, { manifest, files: { 'agents/a.md': '' } }));
  assert.throws(build({ skills: './nope' }), /plugin\.json: "skills": "\.\/nope" does not exist/);
  assert.throws(build({ commands: './../other' }), /plugin\.json: "commands": the path .* must start with "\.\/" and stay/);
  assert.throws(build({ hooks: 'hooks.json' }), /plugin\.json: "hooks": the path/);
  assert.throws(build({ agents: './agents' }), /plugin\.json: "agents": "\.\/agents" is not a \.md file/);
});

test('AC-3: a symbolic link stops the build, so no file from outside becomes public', (t) => {
  const root = marketplace(t);
  symlinkSync(SCRIPT, join(root, 'plugins/demo/notes.md'));
  assert.throws(() => buildIndex(root), /plugins\/demo\/notes\.md: is a symbolic link/);
});

test('AC-3: a file with a secret stops the build', (t) => {
  const root = marketplace(t, { files: { 'skills/a/SKILL.md': `ghp_${'a'.repeat(36)}` } });
  assert.throws(() => buildIndex(root), /skills\/a\/SKILL\.md:1: contains a GitHub token/);
});

test('AC-3: the command prints the number of artifacts and writes the files', (t) => {
  const out = join(marketplace(t), 'out');
  const { status, stdout } = spawnSync(process.execPath, [SCRIPT, '--root', SAMPLE, '--out', out], { encoding: 'utf8' });
  assert.equal(status, 0);
  assert.match(stdout, /^13 artifacts\n {2}plugins: 4\n {2}skills: 5\n/);
  for (const [name, text] of sample) assert.equal(readFileSync(join(out, name), 'utf8'), text);
});

// ---------- AC-4

/** Word → paths of the artifacts, read the same way as the site does it. */
function wordIndex(files) {
  const all = json(files, 'data/catalog.json').artifacts;
  const lines = files.get('data/words.txt').trimEnd().split('\n');
  return new Map(lines.map((line) => {
    const [word, ...numbers] = line.split(' ');
    return [word, numbers.map((n) => all[Number(n)].path)];
  }));
}

test('AC-4: a word that is only in the full text is in the word list', () => {
  const all = json(sample, 'data/catalog.json').artifacts;
  assert.equal(JSON.stringify(all).includes('cardinality'), false);
  assert.deepEqual(wordIndex(sample).get('cardinality'), ['plugins/complete-tools/skills/table-design']);
});

test('AC-4: the word list is sorted, in lower case, with each artifact once', (t) => {
  const files = { 'skills/a/SKILL.md': 'Zebra ZEBRA zebra2 constructor __proto__ Їжак' };
  const built = buildIndex(marketplace(t, { files }));
  assert.equal(built.get('data/words.txt'), 'constructor 1\ndemo 0\nproto 1\nzebra 1\nzebra2 1\nїжак 1\n');
});

// ---------- AC-14

test('AC-14: complete-tools has a value for every fact of its own', () => {
  const facts = {
    hooks: [
      {
        event: 'PostToolUse',
        matcher: 'Write|Edit',
        kind: 'command',
        value: 'node ${CLAUDE_PLUGIN_ROOT}/scripts/check-file.mjs --quiet',
      },
      { event: 'Stop', kind: 'prompt', value: 'Did the answer name each changed table?' },
      {
        event: 'PreToolUse',
        matcher: 'Bash',
        kind: 'command',
        value: '"${CLAUDE_PLUGIN_ROOT}"/scripts/check-names.sh',
        inside: { type: 'skill', name: 'naming-rules' },
      },
    ],
    mcpServers: [{ name: 'table-info', kind: 'command', value: 'node ${CLAUDE_PLUGIN_ROOT}/scripts/server.mjs' }],
    agentTools: [{ agent: 'schema-reviewer', tools: ['Read', 'Grep', 'Glob'], except: [] }],
    agentModels: [{ agent: 'schema-reviewer', model: 'sonnet' }],
    skillStart: [
      { type: 'skill', name: 'naming-rules', start: 'claude' },
      { type: 'skill', name: 'table-design', start: 'both' },
      { type: 'command', name: 'release-notes', start: 'user' },
    ],
    scripts: [
      'bin/table-check',
      'scripts/check-file.mjs',
      'scripts/check-names.sh',
      'scripts/server.mjs',
      'scripts/watch.sh',
    ],
    otherParts: [
      { kind: 'monitor', name: 'schema-changes', detail: '"${CLAUDE_PLUGIN_ROOT}"/scripts/watch.sh' },
      { kind: 'output-style', name: 'short-answers' },
      { kind: 'user-config', name: 'table_prefix', detail: 'Table prefix' },
      { kind: 'program', name: 'bin/table-check' },
    ],
    otherPlugins: [],
  };
  assert.deepEqual(detail(sample, 'plugins/complete-tools').facts, facts);
  assert.deepEqual(detail(sample, 'plugins/complete-tools/mcp/table-info').facts, facts, 'the same on each component');
});

test('AC-14: simple-skill has empty lists', () => {
  const { skillStart, ...others } = detail(sample, 'plugins/simple-skill').facts;
  assert.deepEqual(skillStart, [{ type: 'skill', name: 'plain-words', start: 'both' }]);
  assert.equal(Object.keys(others).length, 7);
  for (const [name, list] of Object.entries(others)) assert.deepEqual(list, [], name);
});

test('AC-14: needs-others lists simple-skill', () => {
  assert.deepEqual(detail(sample, 'plugins/needs-others').facts.otherPlugins, [
    { name: 'simple-skill', path: 'plugins/simple-skill' },
  ]);
});

test('AC-14: other plugins include indirect ones, each once, also in a circle', (t) => {
  const root = marketplace(t);
  const dependencies = { demo: ['b'], b: [{ name: 'c' }, 'demo'], c: ['b'] };
  write(root, '.claude-plugin/marketplace.json', {
    name: 'test',
    plugins: Object.keys(dependencies).map((name) => ({ name, source: `./plugins/${name}` })),
  });
  for (const [name, list] of Object.entries(dependencies)) {
    write(root, `plugins/${name}/README.md`, name);
    write(root, `plugins/${name}/CHANGELOG.md`, CHANGELOG);
    write(root, `plugins/${name}/.claude-plugin/plugin.json`, { name, version: '1.0.0', dependencies: list });
  }
  assert.deepEqual(detail(buildIndex(root), 'plugins/demo').facts.otherPlugins.map((p) => p.name), ['b', 'c']);
});

test('AC-14: an unknown dependency is an error', (t) => {
  const root = marketplace(t, { manifest: { dependencies: ['nope'] } });
  assert.throws(() => buildIndex(root), /demo: dependency "nope" is not in this marketplace/);
});

test('AC-14: each kind of hook shows what it runs', (t) => {
  const hooks = [
    { type: 'command', command: 'node', args: ['a b.mjs', '--x'] },
    { type: 'http', url: 'https://example.com/hook' },
    { type: 'mcp_tool', server: 'plugin:demo:db', tool: 'scan' },
    { type: 'agent', prompt: 'Check it' },
  ];
  const { facts } = demo(t, { manifest: { hooks: { Stop: [{ matcher: '*', hooks }] } } });
  assert.deepEqual(facts.hooks, [
    { event: 'Stop', kind: 'command', value: 'node "a b.mjs" --x' },
    { event: 'Stop', kind: 'http', value: 'https://example.com/hook' },
    { event: 'Stop', kind: 'mcp_tool', value: 'plugin:demo:db/scan' },
    { event: 'Stop', kind: 'agent', value: 'Check it' },
  ]);
});

test('AC-14: a hook in a command is shown, and only the hooks file makes a hooks artifact', (t) => {
  const hooks = '---\nhooks:\n  Stop:\n    - hooks:\n        - type: command\n          command: run-it\n---\n';
  const plugin = demo(t, { files: { 'commands/a.md': hooks } });
  assert.deepEqual(plugin.facts.hooks, [
    { event: 'Stop', kind: 'command', value: 'run-it', inside: { type: 'command', name: 'a' } },
  ]);
  assert.deepEqual(names(plugin, 'hooks'), []);
});

test('AC-14: a remote MCP server shows its address and the command for its headers', (t) => {
  const server = { type: 'http', url: 'https://example.com/mcp', headersHelper: './token.sh' };
  assert.deepEqual(demo(t, { files: { '.mcp.json': { mcpServers: { api: server } } } }).facts.mcpServers, [
    { name: 'api', kind: 'url', value: 'https://example.com/mcp', headersCommand: './token.sh' },
  ]);
});

test('AC-14: agent tools are a list, all tools, or all tools except some', (t) => {
  const files = {
    'agents/a.md': '---\ntools: Agent(x, y), Read\n---\n',
    'agents/b.md': '---\nname: b\n---\n',
    'agents/c.md': '---\ndisallowedTools: [Write, Edit]\n---\n',
  };
  const { facts } = demo(t, { files });
  assert.deepEqual(facts.agentTools, [
    { agent: 'a', tools: ['Agent(x, y)', 'Read'], except: [] },
    { agent: 'b', tools: 'all', except: [] },
    { agent: 'c', tools: 'all', except: ['Write', 'Edit'] },
  ]);
  assert.deepEqual(facts.agentModels, []);
});

test('AC-14: a script has a script extension, the executable bit, or "#!" at the start', (t) => {
  const root = marketplace(t, {
    files: { 'a.PY': '', 'tools/b': '#!/bin/sh\n', 'tools/c': 'x', 'notes.txt': '#1', 'node_modules/d/e.js': '' },
  });
  chmodSync(join(root, 'plugins/demo/tools/c'), 0o755);
  assert.deepEqual(detail(buildIndex(root), 'plugins/demo').facts.scripts, ['a.PY', 'tools/b', 'tools/c']);
});

test('AC-14: other parts have every part without a card', (t) => {
  const manifest = {
    mcpServers: { chat: { command: 'chat' } },
    channels: [{ server: 'chat', displayName: 'Chat', userConfig: { token: { title: 'Token' } } }],
    lspServers: { go: { command: 'gopls', args: ['serve'] } },
    experimental: { monitors: [{ name: 'log', command: 'tail -f log', description: 'Log' }], future: 1 },
    network: { hosts: ['api.example.com'] },
    homepage: 'https://example.com',
  };
  const files = {
    'hooks/hooks.json': { modules: ['./register.js'] },
    'hooks/register.js': '',
    'themes/dark.json': { name: 'Dark' },
    'output-styles/short.md': 'Short.',
    'workflows/audit.js': '',
    'package.json': { dependencies: { zod: '^4.0.0' }, devDependencies: { vite: '8.0.0' } },
    'package-lock.json': {},
  };
  assert.deepEqual(demo(t, { manifest, files }).facts.otherParts, [
    { kind: 'mod', name: 'hooks/register.js' },
    { kind: 'monitor', name: 'log', detail: 'tail -f log' },
    { kind: 'lsp-server', name: 'go', detail: 'gopls serve' },
    { kind: 'theme', name: 'Dark' },
    { kind: 'output-style', name: 'short' },
    { kind: 'workflow', name: 'workflows/audit.js' },
    { kind: 'channel', name: 'Chat', detail: 'chat' },
    { kind: 'user-config', name: 'chat.token', detail: 'Token' },
    { kind: 'npm-package', name: 'zod', detail: '^4.0.0' },
    { kind: 'manifest-field', name: 'network', detail: '{"hosts":["api.example.com"]}' },
    { kind: 'manifest-field', name: 'experimental.future', detail: '1' },
  ]);
});

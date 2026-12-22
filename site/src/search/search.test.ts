import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { buildIndex } from '../../../scripts/build-index.mjs';
import type { ArtifactSummary, Catalog } from '../shared/types.ts';
import { matches, parseQuery, readWordList, search } from './search.ts';

type Sample = Partial<ArtifactSummary> & { fullText?: string };

/** Creates the two data files that the site loads. */
function sampleData(samples: Sample[]) {
  const artifacts = samples.map(({ fullText, ...sample }): ArtifactSummary => {
    const { type = 'skill', name = 'sample', plugin = 'tools' } = sample;
    return { path: `plugins/${plugin}/${type}/${name}`, type, name, plugin, keywords: [], ...sample };
  });
  const catalog: Catalog = { schema: 1, marketplace: 'sample', repository: 'owner/sample', artifacts };
  const numbers = new Map<string, number[]>();
  samples.forEach(({ fullText = '' }, number) => {
    for (const word of new Set(fullText.toLowerCase().match(/[\p{L}\p{N}]+/gu))) {
      numbers.set(word, [...(numbers.get(word) ?? []), number]);
    }
  });
  const text = [...numbers].map(([word, list]) => `${word} ${list.join(' ')}\n`).join('');
  return { catalog, wordList: readWordList(text) };
}

function find(samples: Sample[], query: string) {
  const { catalog, wordList } = sampleData(samples);
  return search(catalog, wordList, parseQuery(query));
}

const names = (samples: Sample[], query: string) => find(samples, query).map(({ artifact }) => artifact.name);

const ONE_OF_EACH: Sample[] = [
  { type: 'skill', name: 'zod' },
  { type: 'agent', name: 'reviewer' },
  { type: 'mcp', name: 'local' },
  { type: 'command', name: 'notes' },
  { type: 'plugin', name: 'tools' },
  { type: 'hooks', name: 'tools hooks' },
  { type: 'agent', name: 'architect' },
  { type: 'plugin', name: 'basics' },
];

const FOUR_FIELDS: Sample[] = [
  { name: 'postgresql-table-design' },
  { name: 'b', keywords: ['database', 'schema'] },
  { name: 'c', description: 'Use this skill when designing indexes.' },
  { name: 'd', fullText: '# Rules\nNormalize first.' },
];

test('AC-4: a word that only one field has finds the artifact, and the result names the field', () => {
  const result = (query: string) => find(FOUR_FIELDS, query).map(({ artifact, field }) => [artifact.name, field]);
  assert.deepEqual(result('table'), [['postgresql-table-design', 'name']]);
  assert.deepEqual(result('schema'), [['b', 'keywords']]);
  assert.deepEqual(result('indexes'), [['c', 'description']]);
  assert.deepEqual(result('normalize'), [['d', 'text']]);
});

test('AC-4: a query with two words finds an artifact that has only one of them', () => {
  assert.deepEqual(names(FOUR_FIELDS, 'schema kubernetes'), ['b']);
});

test('AC-4: upper and lower case are equal', () => {
  assert.deepEqual(names([{ name: 'OWASP-check' }], 'owasp'), ['OWASP-check']);
  assert.deepEqual(names([{ name: 'a', fullText: 'Based on OWASP.' }], 'OwAsP'), ['a']);
});

test('AC-4: a match at the start of a word counts, a match inside a word does not', () => {
  assert.equal(matches('testing', 'test'), true);
  assert.equal(matches('latest', 'test'), false);
  const samples = [{ name: 'a', description: 'For testing.' }, { name: 'b', description: 'Latest.' }];
  assert.deepEqual(names(samples, 'test'), ['a']);
});

test('AC-4: the plugin name alone does not find a component', () => {
  assert.deepEqual(names([{ name: 'zod', plugin: 'backend' }], 'backend'), []);
});

test('AC-4: the query "constructor" works like any other word', () => {
  assert.deepEqual(names([{ name: 'a' }], 'constructor'), []);
  assert.deepEqual(names([{ name: 'a' }, { name: 'b', fullText: 'Call the constructor.' }], 'constructor'), ['b']);
});

test('AC-4: a Ukrainian query finds nothing in English text', () => {
  assert.deepEqual(parseQuery('база даних'), { kind: 'words', words: ['база', 'даних'] });
  assert.deepEqual(names(ONE_OF_EACH, 'база даних'), []);
});

test('AC-4: a query without letters and digits finds nothing', () => {
  assert.deepEqual(parseQuery('&#'), { kind: 'words', words: [] });
  assert.deepEqual(names(ONE_OF_EACH, '&#'), []);
});

test('AC-4: an empty query shows all artifacts, plugins first, then by name', () => {
  assert.deepEqual(parseQuery(''), { kind: 'all' });
  assert.deepEqual(parseQuery(' \n'), { kind: 'all' });
  assert.deepEqual(names(ONE_OF_EACH, ''), [
    'basics', 'tools', 'architect', 'local', 'notes', 'reviewer', 'tools hooks', 'zod',
  ]);
});

test('AC-5: "I need a skill for postgres" gives the same result as "postgres"', () => {
  assert.deepEqual(parseQuery('I need a skill for postgres'), parseQuery('postgres'));
  const samples = [{ name: 'postgres-basics' }, { name: 'skill-for-forms' }, { name: 'a', fullText: 'Postgres.' }];
  assert.deepEqual(names(samples, 'I need a skill for postgres'), ['postgres-basics', 'a']);
});

test('AC-5: a query with only filler words is searched as it is', () => {
  assert.deepEqual(parseQuery('for that'), { kind: 'words', words: ['for', 'that'] });
  const samples = [{ name: 'a', description: 'Rules for that.' }, { name: 'b', description: 'Rules.' }];
  assert.deepEqual(names(samples, 'for that'), ['a']);
});

test('AC-5: each search word is used once', () => {
  assert.deepEqual(parseQuery('Zod zod, ZOD schema'), { kind: 'words', words: ['zod', 'schema'] });
});

test('AC-5: the end of a short form is not a search word', () => {
  assert.deepEqual(parseQuery("I'm looking for postgres"), parseQuery('postgres'));
  assert.deepEqual(parseQuery('I don’t have a postgres skill'), parseQuery('postgres'));
});

test('AC-5: "server" is a filler word only together with "mcp"', () => {
  assert.deepEqual(parseQuery('mcp server for postgres'), parseQuery('postgres'));
  assert.deepEqual(parseQuery('I need a server'), { kind: 'words', words: ['server'] });
});

test('AC-20: "agent", "agents" and "I need an agent" show all agents and nothing else', () => {
  const samples = [...ONE_OF_EACH, { type: 'skill' as const, name: 'agent-rules' }];
  for (const query of ['agent', 'agents', 'I need an agent']) {
    assert.deepEqual(names(samples, query), ['architect', 'reviewer'], query);
  }
});

test('AC-20: "skill agent" shows all skills and all agents, by name', () => {
  assert.deepEqual(names(ONE_OF_EACH, 'skill agent'), ['architect', 'reviewer', 'zod']);
});

test('AC-20: each type has a singular and a plural name', () => {
  const queries = {
    plugin: ['plugin', 'plugins'],
    skill: ['skill', 'Skills'],
    command: ['command', 'commands'],
    agent: ['agent', 'agents'],
    hooks: ['hook', 'hooks'],
    mcp: ['mcp server', 'MCP servers', 'mcp'],
  };
  for (const [type, list] of Object.entries(queries)) {
    for (const query of list) assert.deepEqual(parseQuery(query), { kind: 'types', types: [type] }, query);
  }
  assert.deepEqual(names(ONE_OF_EACH, 'MCP servers'), ['local']);
});

test('AC-20: a type name with a search word is a text search', () => {
  assert.deepEqual(parseQuery('agent zod'), { kind: 'words', words: ['zod'] });
});

test('AC-6: more different search words come first, also when the field is worse', () => {
  const samples = [
    { name: 'schema' },
    { name: 'z', fullText: 'A database schema.' },
    { name: 'y', description: 'schema schema schema' },
  ];
  const results = find(samples, 'database schema');
  assert.deepEqual(results.map(({ artifact }) => artifact.name), ['z', 'schema', 'y']);
  assert.deepEqual(results.map(({ words }) => words), [['database', 'schema'], ['schema'], ['schema']]);
});

test('AC-6: with equal words, the order is name, keywords, description, full text', () => {
  const samples = [
    { name: 'a', fullText: 'schema' },
    { name: 'b', description: 'schema' },
    { name: 'c', keywords: ['schema'] },
    { name: 'schema' },
  ];
  assert.deepEqual(names(samples, 'schema'), ['schema', 'c', 'b', 'a']);
});

test('AC-6: a word in two fields uses the better field', () => {
  const samples = [
    { name: 'a', description: 'schema' },
    { name: 'b', keywords: ['schema'], description: 'schema', fullText: 'schema' },
  ];
  assert.deepEqual(find(samples, 'schema').map(({ artifact, field }) => [artifact.name, field]), [
    ['b', 'keywords'],
    ['a', 'description'],
  ]);
});

test('AC-6: equal results are sorted by name, then by plugin', () => {
  const samples = [
    { name: 'schema-b' },
    { name: 'schema-a', plugin: 'two' },
    { name: 'Schema-C' },
    { name: 'schema-a', plugin: 'one' },
  ];
  assert.deepEqual(find(samples, 'schema').map(({ artifact }) => [artifact.name, artifact.plugin]), [
    ['schema-a', 'one'],
    ['schema-a', 'two'],
    ['schema-b', 'tools'],
    ['Schema-C', 'tools'],
  ]);
});

test('AC-7: "postgrs" and "secutity" find "postgres" and "security"', () => {
  const samples = [{ name: 'postgres' }, { name: 'a', fullText: 'Check security.' }];
  assert.deepEqual(names(samples, 'postgrs'), ['postgres']);
  assert.deepEqual(names(samples, 'secutity'), ['a']);
});

test('AC-7: the four-letter "tets" does not find "test"', () => {
  assert.equal(matches('test', 'tets'), false);
  assert.deepEqual(names([{ name: 'test' }], 'tets'), []);
});

test('AC-7: one wrong, missing or extra letter is allowed at each place of the word', () => {
  const wrong = ['xecurity', 'secxrity', 'securitx'];
  const missing = ['ecurity', 'secrity', 'securit'];
  const extra = ['xsecurity', 'secxurity', 'securityx'];
  for (const word of [...wrong, ...missing, ...extra]) assert.equal(matches('security', word), true, word);
});

test('AC-7: two mistakes are too many', () => {
  for (const word of ['xxcurity', 'secruity', 'curity', 'securityxx']) {
    assert.equal(matches('security', word), false, word);
  }
});

test('AC-7: a mistake is also allowed when the word is only the start of a longer word', () => {
  assert.equal(matches('postgresql', 'postgrs'), true);
  assert.equal(matches('tests', 'tezts'), true);
  assert.equal(matches('test', 'tests'), true);
});

test('the word list: one line for each word, with artifact numbers', () => {
  assert.deepEqual(readWordList('schema 0 12\nбаза 3\n'), new Map([['schema', [0, 12]], ['база', [3]]]));
  assert.deepEqual(readWordList(''), new Map());
});

test('AC-4: the search works on the real data files of the sample marketplace', () => {
  const files = buildIndex(fileURLToPath(new URL('../../fixtures/marketplace', import.meta.url)));
  const catalog: Catalog = JSON.parse(files.get('data/catalog.json') ?? '');
  const wordList = readWordList(files.get('data/words.txt') ?? '');
  const paths = (query: string) => search(catalog, wordList, parseQuery(query)).map(({ artifact }) => artifact.path);

  assert.equal(paths('').length, catalog.artifacts.length);
  assert.deepEqual(paths('agent'), ['plugins/complete-tools/agents/schema-reviewer']);
  assert.deepEqual(paths('table design').slice(0, 2), [
    'plugins/complete-tools/skills/table-design',
    'plugins/needs-others/skills/table-design',
  ]);
  // Each word of the full texts finds the artifacts of its line.
  for (const [word, numbers] of wordList) {
    const found = new Set(search(catalog, wordList, { kind: 'words', words: [word] }).map(({ artifact }) => artifact));
    for (const number of numbers) assert.ok(found.has(catalog.artifacts[number]), `${word} ${number}`);
  }
});

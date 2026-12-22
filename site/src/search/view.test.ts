import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { ArtifactSummary, ArtifactType } from '../shared/types.ts';
import type { SearchResult } from './search.ts';
import { NO_FILTERS, applyFilters, countOptions, limitQuery, readAddress, writeAddress } from './view.ts';

const artifact = (type: ArtifactType, name: string, plugin: string, category?: string): ArtifactSummary => ({
  path: `plugins/${plugin}/${type}/${name}`,
  type,
  name,
  plugin,
  keywords: [],
  ...(category && { category }),
});

const ARTIFACTS = [
  artifact('plugin', 'review', 'review', 'Quality'),
  artifact('skill', 'security', 'review', 'Quality'),
  artifact('agent', 'reviewer', 'review', 'Quality'),
  artifact('plugin', 'backend', 'backend', 'Code'),
  artifact('skill', 'zod', 'backend', 'Code'),
  artifact('skill', 'plain-words', 'writing'),
];
const RESULTS: SearchResult[] = ARTIFACTS.map((artifact) => ({ artifact, words: [] }));

const names = (filters: Partial<typeof NO_FILTERS>) =>
  applyFilters(RESULTS, { ...NO_FILTERS, ...filters }).map(({ artifact }) => artifact.name);

test('AC-10: without filters, all results stay in the same order', () => {
  assert.deepEqual(names({}), ['review', 'security', 'reviewer', 'backend', 'zod', 'plain-words']);
});

test('AC-10: two types show both types', () => {
  assert.deepEqual(names({ type: ['plugin', 'agent'] }), ['review', 'reviewer', 'backend']);
});

test('AC-10: a type and a plugin show only this type in this plugin', () => {
  assert.deepEqual(names({ type: ['skill'], plugin: ['review'] }), ['security']);
});

test('AC-10: an artifact must match a value in each of the three groups', () => {
  assert.deepEqual(names({ type: ['skill'], plugin: ['review', 'backend'], category: ['Code'] }), ['zod']);
});

test('AC-10: an artifact without a category is shown only when no category is selected', () => {
  assert.deepEqual(names({ plugin: ['writing'] }), ['plain-words']);
  assert.deepEqual(names({ plugin: ['writing'], category: ['Code', 'Quality'] }), []);
});

test('AC-10: an unknown filter value finds nothing', () => {
  assert.deepEqual(names({ type: ['theme'] }), []);
});

test('AC-10: a count follows the results and the other groups, not its own group', () => {
  const filters = { ...NO_FILTERS, type: ['skill'], plugin: ['review'] };
  const found = RESULTS.filter(({ artifact }) => artifact.name !== 'reviewer');
  assert.deepEqual(countOptions(ARTIFACTS, found, filters), {
    type: [
      { value: 'plugin', count: 1 },
      { value: 'skill', count: 1 },
      { value: 'command', count: 0 },
      { value: 'agent', count: 0 },
      { value: 'hooks', count: 0 },
      { value: 'mcp', count: 0 },
    ],
    plugin: [
      { value: 'backend', count: 1 },
      { value: 'review', count: 1 },
      { value: 'writing', count: 1 },
    ],
    category: [
      { value: 'Code', count: 0 },
      { value: 'Quality', count: 1 },
    ],
  });
});

test('AC-11: an address gives back the same query and filters', () => {
  const values = ['a&b', '#1', '"x" \'y\'', 'база даних', 'a+b c%20', '👍', '?q=1&type=skill'];
  for (const value of values) {
    const view = { query: value, filters: { type: ['skill', 'agent'], plugin: [value], category: values } };
    assert.deepEqual(readAddress(writeAddress(view)), view);
  }
});

test('AC-11: the address has the form of the plan', () => {
  const filters = { type: ['skill', 'agent'], plugin: ['review'], category: ['Code'] };
  assert.equal(
    writeAddress({ query: 'zod schema', filters }),
    '?q=zod+schema&type=skill&type=agent&plugin=review&category=Code',
  );
});

test('AC-11: an empty view has an empty address', () => {
  const empty = { query: '', filters: NO_FILTERS };
  assert.equal(writeAddress(empty), '');
  assert.deepEqual(readAddress(''), empty);
});

test('AC-11: an unknown filter value stays in the address', () => {
  const view = readAddress('?type=theme&plugin=removed');
  assert.deepEqual(view.filters, { type: ['theme'], plugin: ['removed'], category: [] });
  assert.equal(writeAddress(view), '?type=theme&plugin=removed');
});

test('AC-11: empty and repeated filter values are not used', () => {
  assert.deepEqual(readAddress('?type=&type=skill&type=skill').filters.type, ['skill']);
});

test('Limits: a query has at most 200 characters, also in the address', () => {
  assert.equal(limitQuery('a'.repeat(201)), 'a'.repeat(200));
  assert.equal(readAddress(`?q=${'a'.repeat(201)}`).query, 'a'.repeat(200));
  assert.equal(writeAddress({ query: 'a'.repeat(201), filters: NO_FILTERS }), `?q=${'a'.repeat(200)}`);
});

test('Limits: the limit does not cut an emoji in two', () => {
  assert.equal(limitQuery(`${'a'.repeat(199)}👍`), 'a'.repeat(199));
  assert.equal(limitQuery(`${'a'.repeat(198)}👍b`), `${'a'.repeat(198)}👍`);
});

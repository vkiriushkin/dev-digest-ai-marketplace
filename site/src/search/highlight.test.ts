import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parts, snippet } from './highlight.ts';

const FILLING = 'one two three four five six seven eight nine ten '.repeat(20);
const join = (list: { text: string }[]) => list.map(({ text }) => text).join('');
const hits = (list: { text: string; hit: boolean }[]) => list.filter(({ hit }) => hit).map(({ text }) => text);

test('AC-9: a text is split into matched words and the text between them', () => {
  assert.deepEqual(parts('postgresql-table-design', ['table']), [
    { text: 'postgresql-', hit: false },
    { text: 'table', hit: true },
    { text: '-design', hit: false },
  ]);
});

test('AC-9: the whole word is highlighted, in its own upper and lower case', () => {
  assert.deepEqual(hits(parts('PostgreSQL and Testing.', ['postgrs', 'test'])), ['PostgreSQL', 'Testing']);
});

test('AC-9: the parts together are the same text', () => {
  const text = '  <b>"База" & Schema</b>\n\n👍 schema ';
  assert.equal(join(parts(text, ['schema'])), text);
  assert.deepEqual(hits(parts(text, ['schema'])), ['Schema', 'schema']);
});

test('AC-9: a text without a match is one part, and an empty text has no parts', () => {
  assert.deepEqual(parts('No match here.', ['schema']), [{ text: 'No match here.', hit: false }]);
  assert.deepEqual(parts('No words.', []), [{ text: 'No words.', hit: false }]);
  assert.deepEqual(parts('', ['schema']), []);
});

test('AC-9: a snippet of a match at the start of a long text', () => {
  const result = snippet(`Schema ${FILLING}`, ['schema']);
  assert.ok(result);
  assert.deepEqual([result.cutStart, result.cutEnd], [false, true]);
  assert.deepEqual(result.parts[0], { text: 'Schema', hit: true });
});

test('AC-9: a snippet of a match in the middle has words on both sides', () => {
  const result = snippet(`${FILLING}schema ${FILLING}`, ['schema']);
  assert.ok(result);
  assert.deepEqual([result.cutStart, result.cutEnd], [true, true]);
  assert.match(join(result.parts), /^[a-z]+ .*\bten schema one two\b/);
  assert.deepEqual(hits(result.parts), ['schema']);
});

test('AC-9: a snippet of a match at the end of a long text', () => {
  const result = snippet(`${FILLING}schema`, ['schema']);
  assert.ok(result);
  assert.deepEqual([result.cutStart, result.cutEnd], [true, false]);
  assert.match(join(result.parts), /ten schema$/);
});

test('AC-9: a snippet has about 160 characters and only whole words', () => {
  const known = new Set(`${FILLING}schema`.split(' '));
  for (const text of [`schema ${FILLING}`, `${FILLING}schema ${FILLING}`, `${FILLING}schema`]) {
    const result = join(snippet(text, ['schema'])?.parts ?? []);
    assert.ok(result.length > 140 && result.length <= 160, String(result.length));
    for (const word of result.split(' ')) assert.ok(known.has(word), word);
  }
});

test('AC-9: a short text is not cut, and line breaks become spaces', () => {
  assert.deepEqual(snippet('\n# Rules\n\nCheck the schema.\n', ['schema']), {
    parts: [
      { text: '# Rules Check the ', hit: false },
      { text: 'schema', hit: true },
      { text: '.', hit: false },
    ],
    cutStart: false,
    cutEnd: false,
  });
});

test('AC-9: a snippet does not cut an emoji in two', () => {
  for (const shift of ['', 'a']) {
    const result = snippet(`${shift}${'👍'.repeat(200)} schema ${'👍'.repeat(200)}`, ['schema']);
    assert.ok(join(result?.parts ?? []).isWellFormed());
  }
});

test('AC-9: a text without a match has no snippet', () => {
  assert.equal(snippet(FILLING, ['schema']), undefined);
  assert.equal(snippet(FILLING, []), undefined);
});

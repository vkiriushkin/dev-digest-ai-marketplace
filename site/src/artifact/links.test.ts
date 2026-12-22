import assert from 'node:assert/strict';
import { test } from 'node:test';
import { NOTE_PREFIX, headingIds, prefixAnchor, safeLink } from './links.ts';

test('AC-12: http, https and #anchor links are accepted', () => {
  for (const url of [
    'https://example.com/',
    'http://example.com/a?b=c&d=e#f',
    'HTTPS://example.com',
    'https://example.com/a:b',
    '#a',
    '#wide-table',
    '#%D1%82%D0%B0%D0%B1%D0%BB%D0%B8%D1%86%D1%8F',
  ]) {
    assert.equal(safeLink(url), url, url);
  }
});

test('AC-12: all other links are refused', () => {
  for (const url of [
    'javascript:alert(1)',
    'JaVaScRiPt:alert(1)',
    'javascript://example.com/%0Aalert(1)',
    'data:text/html,<p>data</p>',
    'mailto:name@example.com',
    'vbscript:x',
    'blob:https://example.com/1',
    'file:///etc/hosts',
    'ftp://example.com/',
    '//example.com/',
    '\\\\example.com/',
    'https:\\\\example.com/',
    'https:example.com',
    'https:/example.com',
    'https://',
    '/plugins/',
    'docs/details.md',
    '../README.md',
    '?q=a',
    '#',
    '',
  ]) {
    assert.equal(safeLink(url), undefined, url);
  }
});

test('AC-12: addresses with control characters or spaces are refused', () => {
  for (const url of [
    'java\nscript:alert(1)',
    'java\tscript:alert(1)',
    '\u0001javascript:alert(1)',
    ' javascript:alert(1)',
    ' https://example.com/',
    'https://exa\nmple.com/',
    'https://example.com/\u0000',
    'https://example.com/\u0085',
    '#a\nb',
  ]) {
    assert.equal(safeLink(url), undefined, JSON.stringify(url));
  }
});

test('AC-12: an anchor gets the prefix of the text, and other addresses do not change', () => {
  assert.equal(prefixAnchor('#root'), '#text-root');
  assert.equal(prefixAnchor('https://example.com/#a'), 'https://example.com/#a');
});

test('AC-12: a heading gets its own id with the prefix', () => {
  const idOf = headingIds();
  assert.equal(idOf('Wide table'), 'text-wide-table');
  assert.equal(idOf('Wide table'), 'text-wide-table-1');
  assert.equal(idOf('Wide table 1'), 'text-wide-table-1-1');
  assert.equal(idOf('What it *does*, "now" & here'), 'text-what-it-does-now--here');
  assert.equal(idOf('Таблиця'), 'text-таблиця');
  assert.equal(idOf('constructor'), 'text-constructor');
  assert.equal(idOf('🙂'), 'text-');
  assert.equal(idOf(''), 'text--1');
});

test('AC-12: a heading cannot take the id of a footnote', () => {
  assert.ok(!headingIds()('note:fn-1').startsWith(NOTE_PREFIX));
});

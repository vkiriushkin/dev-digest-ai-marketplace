import assert from 'node:assert/strict';
import { globSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { parseAst } from 'vite';
import { strings } from './strings.ts';

const SRC = join(import.meta.dirname, '..');
/** Attributes that a person reads or hears. */
const TEXT_ATTRIBUTES = new Set(['aria-label', 'aria-description', 'aria-valuetext', 'placeholder', 'title', 'alt']);

/** The texts that are written in a component. Signs without a letter or digit, for example ":", are not a text. */
function ownTexts(code: string): string[] {
  const found: string[] = [];
  const add = (text: string) => {
    if (/[\p{L}\p{N}]/u.test(text)) found.push(text.trim());
  };
  /** The values that an expression can show. A function call and a variable are not a written text. */
  const value = (node: any): void => {
    if (node?.type === 'Literal' && typeof node.value !== 'boolean' && node.value !== null) add(String(node.value));
    if (node?.type === 'TemplateLiteral') {
      node.quasis.forEach((part: any) => add(part.value.cooked ?? ''));
      node.expressions.forEach(value);
    }
    if (node?.type === 'JSXExpressionContainer') value(node.expression);
    if (node?.type === 'ParenthesizedExpression') value(node.expression);
    if (node?.type === 'ConditionalExpression') [node.consequent, node.alternate].forEach(value);
    if (node?.type === 'LogicalExpression' || (node?.type === 'BinaryExpression' && node.operator === '+')) {
      [node.left, node.right].forEach(value);
    }
  };
  const visit = (node: any): void => {
    if (Array.isArray(node)) return node.forEach(visit);
    if (!node || typeof node !== 'object') return;
    if (node.type === 'JSXText') add(node.value);
    if (node.type === 'JSXElement' || node.type === 'JSXFragment') node.children.forEach(value);
    if (node.type === 'JSXAttribute' && TEXT_ATTRIBUTES.has(node.name.name)) value(node.value);
    Object.values(node).forEach(visit);
  };
  visit(parseAst(code, { lang: 'tsx' }));
  return found;
}

test('AC-18: no component has its own text, all texts are in strings.ts', () => {
  const files = globSync('**/*.tsx', { cwd: SRC });
  assert.ok(files.length >= 3);
  for (const file of files) assert.deepEqual(ownTexts(readFileSync(join(SRC, file), 'utf8')), [], file);
});

test('AC-18: the check finds a text in each place, and nothing else', () => {
  const cases: [string, string[]][] = [
    ['<p>Hello <b>you</b></p>', ['Hello', 'you']],
    ['<><i/>Text</>', ['Text']],
    ["<p>{'Text'}</p>", ['Text']],
    ["<p>{a ? 'One' : `Two ${b}`}</p>", ['One', 'Two']],
    ["<p>{a && ('Text')}</p>", ['Text']],
    ['<input aria-label="Name" placeholder={"Find"} />', ['Name', 'Find']],
    ['<img alt="Photo" title={`Big ${a}`} />', ['Photo', 'Big']],
    ['<p className="muted" id={"a"}>{text}: {strings.a}, {f("b")} <Card heading="h1" /></p>', []],
    ["<ul>{list.map((a) => <li key='b'>{a.name}</li>)}</ul>", []],
  ];
  for (const [code, expected] of cases) assert.deepEqual(ownTexts(`const x = ${code};`), expected, code);
});

test('AC-18: the texts for "nothing to show" are the texts of the spec', () => {
  assert.equal(strings.nothingFound.title, 'Nothing found.');
  assert.equal(strings.catalog.clear, 'Clear search and filters');
  assert.equal(strings.requestOnGitHub, 'Request it on GitHub');
  assert.equal(strings.noPlugins.title, 'No plugins yet.');
  assert.equal(strings.notFound.title, 'This artifact does not exist or was removed.');
  assert.equal(strings.loadFailed.title, 'The catalog could not be loaded.');
  assert.equal(strings.tryAgain, 'Try again');
});

test('AC-14: the texts of the facts are built from the codes', () => {
  const { hookAction, agentTools, skillStart } = strings.facts;
  assert.equal(hookAction({ event: 'Stop', kind: 'prompt', value: '' }), ', asks a model');
  assert.equal(
    hookAction({
      event: 'PreToolUse',
      matcher: 'Bash',
      kind: 'command',
      value: '',
      inside: { type: 'skill', name: 'naming-rules' },
    }),
    ', after the skill naming-rules starts, for Bash, runs',
  );
  assert.equal(agentTools({ tools: 'all', except: [] }), 'All tools');
  assert.equal(agentTools({ tools: 'all', except: ['Bash', 'Write'] }), 'All tools except Bash, Write');
  assert.equal(agentTools({ tools: ['Read', 'Grep'], except: [] }), 'Read, Grep');
  assert.equal(agentTools({ tools: ['Read', 'Grep'], except: ['Grep'] }), 'Read, Grep, except Grep');
  assert.equal(agentTools({ tools: [], except: [] }), 'No tools');
  assert.deepEqual(Object.values(skillStart), [
    'Only you can start it',
    'Only Claude can start it',
    'You or Claude can start it',
  ]);
});

test('AC-15: the install commands have the right form', () => {
  assert.equal(strings.artifact.addCommand('owner/name'), '/plugin marketplace add owner/name');
  assert.equal(strings.artifact.installCommand('a', 'b'), '/plugin install a@b');
});

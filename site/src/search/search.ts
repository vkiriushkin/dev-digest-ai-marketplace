// The search over data/catalog.json and data/words.txt. Pure functions: no React, no DOM, no network.
import type { ArtifactSummary, ArtifactType, Catalog } from '../shared/types.ts';

/** What the visitor asks for. */
export type Query =
  /** The query is empty: show all artifacts. */
  | { kind: 'all' }
  /** Show all artifacts of these types (AC-20). */
  | { kind: 'types'; types: ArtifactType[] }
  /** Search for these words: lower case, each one once. An empty list finds nothing. */
  | { kind: 'words'; words: string[] };

/** The fields of AC-4, from best to worst (AC-6). `text` is the full text. */
export type Field = 'name' | 'keywords' | 'description' | 'text';

export interface SearchResult {
  artifact: ArtifactSummary;
  /** The search words that this artifact has. Empty when the query is not `words`. */
  words: string[];
  /** The best field with a match. Missing when the query is not `words`. */
  field?: Field;
}

/** Each word of the full texts, with the positions of its artifacts in `Catalog.artifacts`. */
export type WordList = ReadonlyMap<string, readonly number[]>;

const TYPE_NAMES = new Map<string, ArtifactType>([
  ['plugin', 'plugin'],
  ['plugins', 'plugin'],
  ['skill', 'skill'],
  ['skills', 'skill'],
  ['command', 'command'],
  ['commands', 'command'],
  ['agent', 'agent'],
  ['agents', 'agent'],
  ['hook', 'hooks'],
  ['hooks', 'hooks'],
  ['mcp', 'mcp'],
]);

// "don" is here because "don't" loses its end in queryWords.
const COMMON_WORDS = new Set(
  `a an the i me my we us our you your it its is are be am was do does don can could would should will to for of in
  on at by from with about into as and or that this these those which who what when where how there need want find
  show get give have has looking look some something any anything help please`.split(/\s+/),
);

const FIELDS: readonly Field[] = ['name', 'keywords', 'description', 'text'];
const TEXT = FIELDS.indexOf('text');

/** From this length, a word can have one mistake (AC-7). */
const MISTAKE_LENGTH = 5;

const byName = new Intl.Collator('en');

/** Reads data/words.txt. Do this once, after the file is loaded. The format is in types.ts. */
export function readWordList(text: string): WordList {
  const list = new Map<string, number[]>();
  for (const line of text.split('\n')) {
    const [word, ...numbers] = line.split(' ');
    if (word) list.set(word, numbers.map(Number));
  }
  return list;
}

/** Decides what the visitor asks for (AC-5, AC-20). */
export function parseQuery(text: string): Query {
  if (!text.trim()) return { kind: 'all' };
  const all = queryWords(text);
  const isMcp = all.has('mcp');
  // "server" is half of the type name "MCP server". Alone, it is a normal word.
  const isFiller = (word: string) =>
    COMMON_WORDS.has(word) || TYPE_NAMES.has(word) || (isMcp && (word === 'server' || word === 'servers'));

  const words = [...all].filter((word) => !isFiller(word));
  if (words.length) return { kind: 'words', words };
  const types = [...all].flatMap((word) => TYPE_NAMES.get(word) ?? []);
  if (types.length) return { kind: 'types', types: [...new Set(types)] };
  return { kind: 'words', words: [...all] };
}

/**
 * True when the token starts with the word (AC-4). A word with five or more letters can have one wrong, missing or
 * extra letter (AC-7). Both must be in lower case.
 */
export function matches(token: string, word: string): boolean {
  let same = 0;
  while (same < word.length && token[same] === word[same]) same++;
  if (same === word.length) return true;
  if (word.length < MISTAKE_LENGTH) return false;
  // The mistake is at the first different letter. The rest of the word must follow without a mistake.
  const rest = word.slice(same + 1);
  return (
    token.startsWith(rest, same + 1) || // a wrong letter
    token.startsWith(word.slice(same), same + 1) || // a missing letter
    token.startsWith(rest, same) // an extra letter
  );
}

/** Finds the artifacts for a query, in the order of AC-6. */
export function search(catalog: Catalog, wordList: WordList, query: Query): SearchResult[] {
  if (query.kind === 'words') return searchWords(catalog.artifacts, wordList, query.words);
  const artifacts =
    query.kind === 'all'
      ? catalog.artifacts.toSorted((a, b) => pluginsFirst(a, b) || compareNames(a, b))
      : catalog.artifacts.filter(({ type }) => query.types.includes(type)).sort(compareNames);
  return artifacts.map((artifact) => ({ artifact, words: [] }));
}

function searchWords(artifacts: ArtifactSummary[], wordList: WordList, words: string[]): SearchResult[] {
  const inTexts = words.map((word) => artifactsWithText(wordList, word));
  return artifacts
    .flatMap((artifact, number) => {
      const fields = [artifact.name, artifact.keywords.join(' '), artifact.description ?? ''].map(tokens);
      const found: string[] = [];
      let best = FIELDS.length;
      words.forEach((word, i) => {
        let field = fields.findIndex((list) => list.some((token) => matches(token, word)));
        if (field < 0 && inTexts[i].has(number)) field = TEXT;
        if (field < 0) return;
        found.push(word);
        best = Math.min(best, field);
      });
      return found.length ? [{ artifact, words: found, best }] : [];
    })
    .sort((a, b) => b.words.length - a.words.length || a.best - b.best || compareNames(a.artifact, b.artifact))
    .map(({ artifact, words, best }) => ({ artifact, words, field: FIELDS[best] }));
}

function artifactsWithText(wordList: WordList, word: string): Set<number> {
  const found = new Set<number>();
  for (const [token, numbers] of wordList) {
    if (matches(token, word)) for (const number of numbers) found.add(number);
  }
  return found;
}

/** The end of a short form is not a word: "I'm" → "i", "what's" → "what". */
const queryWords = (text: string) =>
  new Set(tokens(text.replace(/(?<=\p{L})['’](?:m|s|d|t|re|ve|ll)(?!\p{L})/giu, '')));

/** The same rule as for data/words.txt. */
const tokens = (text: string): string[] => text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];

const pluginsFirst = (a: ArtifactSummary, b: ArtifactSummary) =>
  Number(b.type === 'plugin') - Number(a.type === 'plugin');

/** Two plugins can have a skill with the same name, so the plugin name decides then. */
const compareNames = (a: ArtifactSummary, b: ArtifactSummary) =>
  byName.compare(a.name, b.name) || byName.compare(a.plugin, b.plugin);

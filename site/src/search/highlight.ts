// Marks the matched words in a text (AC-9). Pure functions: they return data, not HTML.
import { matches } from './search.ts';

/** A piece of a text. The pieces together are the full text. */
export interface Part {
  text: string;
  /** True for a matched word. */
  hit: boolean;
}

export interface Snippet {
  parts: Part[];
  /** True when the text has more before the snippet. */
  cutStart: boolean;
  /** True when the text has more after the snippet. */
  cutEnd: boolean;
}

const SNIPPET_LENGTH = 160;
/** How much text is before the first match. */
const BEFORE_MATCH = 60;

/** Splits a text into matched words and the text between them. `words` are the search words of the query. */
export function parts(text: string, words: readonly string[]): Part[] {
  const result: Part[] = [];
  let end = 0;
  for (const { index, 0: word } of findWords(text, words)) {
    if (index > end) result.push({ text: text.slice(end, index), hit: false });
    result.push({ text: word, hit: true });
    end = index + word.length;
  }
  if (end < text.length) result.push({ text: text.slice(end), hit: false });
  return result;
}

/**
 * Returns about 160 characters around the first match. It cuts only between words, and line breaks become spaces.
 * Returns nothing when there is no match.
 */
export function snippet(text: string, words: readonly string[]): Snippet | undefined {
  const line = text.replace(/\s+/g, ' ').trim();
  const match = findWords(line, words).next().value;
  if (!match) return undefined;

  // Near the end of the text, take more text before the match.
  let start = Math.max(0, Math.min(match.index - BEFORE_MATCH, line.length - SNIPPET_LENGTH));
  let end = Math.min(line.length, Math.max(match.index + match[0].length, start + SNIPPET_LENGTH));
  // Both loops stop at the match at the latest.
  while (!isBorder(line, start)) start++;
  while (!isBorder(line, end)) end--;
  return {
    parts: parts(line.slice(start, end).trim(), words),
    cutStart: start > 0,
    cutEnd: end < line.length,
  };
}

function* findWords(text: string, words: readonly string[]) {
  for (const match of text.matchAll(/[\p{L}\p{N}]+/gu)) {
    const token = match[0].toLowerCase();
    if (words.some((word) => matches(token, word))) yield match;
  }
}

/** False inside a word, and between the two halves of an emoji. */
function isBorder(text: string, position: number): boolean {
  const around = text.slice(Math.max(0, position - 1), position + 1);
  return !/^(?:[\p{L}\p{N}]{2}|[\u{10000}-\u{10FFFF}])$/u.test(around);
}

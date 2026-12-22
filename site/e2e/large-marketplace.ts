// A temporary marketplace with 500 artifacts, for the limits of the spec. The same code always makes the same files.
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

const PLUGINS = 20;
/** For each plugin. With the plugin itself, this gives 25 artifacts. */
const COMPONENTS = [
  ...Array.from({ length: 18 }, (_, i) => ({ type: 'skill', number: i }) as const),
  ...Array.from({ length: 3 }, (_, i) => ({ type: 'command', number: i }) as const),
  ...Array.from({ length: 3 }, (_, i) => ({ type: 'agent', number: i }) as const),
];
export const ARTIFACTS = PLUGINS * (1 + COMPONENTS.length);

// Measured on real skills, agents and commands.
const TEXT_LENGTH = 8300;
const DESCRIPTION_LENGTH = 300;
const WORDS = 10_000;

/** Numbers from 0 to 1 that look random and are the same in each run (mulberry32). */
function randomNumbers(seed: number) {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32;
  };
}

const random = randomNumbers(1);
const pick = <T>(list: readonly T[]) => list[Math.floor(random() * list.length)];

/** 10,000 different words. The first words are the common ones. */
export const words = makeWords();

function makeWords(): string[] {
  const starts = 'b c d f g h j k l m n p r s t v w st tr pr ch sh pl cr br gr'.split(' ');
  const middles = 'a e i o u ea ou io ai'.split(' ');
  const ends = ['', '', 'n', 'r', 's', 't', 'l', 'm', 'ck', 'nd', 'st', 'ng'];
  const found = new Set<string>();
  while (found.size < WORDS) {
    const parts = 1 + Math.floor(random() * 3);
    found.add(Array.from({ length: parts }, () => pick(starts) + pick(middles)).join('') + pick(ends));
  }
  return [...found];
}

/**
 * A word at place n is n times less common than the first one, as in a real language. So a text has about as many
 * different words as a real one. Each number is the sum of the shares up to this word.
 */
const shares: number[] = [];
words.forEach((_, i) => shares.push((shares[i - 1] ?? 0) + 1 / (i + 1)));

function randomWord(): string {
  const target = random() * shares[shares.length - 1];
  let low = 0;
  let high = shares.length - 1;
  while (low < high) {
    const middle = (low + high) >> 1;
    if (shares[middle] < target) low = middle + 1;
    else high = middle;
  }
  return words[low];
}

function randomText(length: number): string {
  let text = randomWord();
  while (text.length < length) text += (random() < 0.1 ? '.\n\n' : ' ') + randomWord();
  return text;
}

/** Writes the marketplace into an empty folder. */
export function writeLargeMarketplace(root: string) {
  const write = (file: string, text: string) => {
    const path = join(root, file);
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, text);
  };
  const description = () => randomText(DESCRIPTION_LENGTH).replace(/\s+/g, ' ');

  const plugins = Array.from({ length: PLUGINS }, (_, i) => {
    const name = `${pick(words)}-tools-${i}`;
    const folder = `plugins/${name}`;
    const manifest = { name, version: '1.0.0', keywords: Array.from({ length: 5 }, () => pick(words)) };
    write(`${folder}/.claude-plugin/plugin.json`, JSON.stringify(manifest));
    write(`${folder}/CHANGELOG.md`, '## 1.0.0\n');
    write(`${folder}/README.md`, randomText(TEXT_LENGTH));
    for (const { type, number } of COMPONENTS) {
      const component = `${pick(words)}-${pick(words)}-${number}`;
      const file = type === 'skill' ? `skills/${component}/SKILL.md` : `${type}s/${component}.md`;
      write(`${folder}/${file}`, `---\ndescription: ${description()}\n---\n\n${randomText(TEXT_LENGTH)}`);
    }
    return { name, source: `./${folder}`, description: description(), category: pick(['database', 'writing', 'tests']) };
  });
  write('.claude-plugin/marketplace.json', JSON.stringify({ name: 'large-marketplace', plugins }));
}

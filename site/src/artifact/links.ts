// Rules for the links and ids of a text that comes from a plugin. The text is not trusted.

/** Before each id from a text, so that a text cannot take an id of the page. */
export const ID_PREFIX = 'text-';
/** Before the ids of footnotes. `slug` removes ":", so a heading cannot take the id of a footnote. */
export const NOTE_PREFIX = `${ID_PREFIX}note:`;

/**
 * The address when a link may use it, or else undefined. Only `http:`, `https:` and `#anchor` are allowed.
 * The rule names what is allowed. A list of what is not allowed would never be complete.
 */
export function safeLink(url: string): string | undefined {
  // Browsers remove some of these characters, so "java\nscript:" can become a script address.
  // They also read "\" as "/".
  if (/[\s\\\p{Cc}]/u.test(url)) return undefined;
  if (/^#./.test(url)) return url;
  // "https:name" without "//" is a relative address in a browser.
  return /^https?:\/\//i.test(url) && URL.canParse(url) ? url : undefined;
}

/** The address of a part of the text: "#rules" → "#text-rules". Other addresses do not change. */
export const prefixAnchor = (url: string) => (url.startsWith('#') ? `#${ID_PREFIX}${url.slice(1)}` : url);

/** Makes ids for headings, in the same way as GitHub: "Wide table" → "text-wide-table". Use one for each text. */
export function headingIds(): (heading: string) => string {
  const used = new Set<string>();
  return (heading) => {
    const id = ID_PREFIX + slug(heading);
    let free = id;
    for (let number = 1; used.has(free); number++) free = `${id}-${number}`;
    used.add(free);
    return free;
  };
}

const slug = (text: string) =>
  text
    .trim()
    .toLowerCase()
    .replace(/[^\p{L}\p{M}\p{N}\s_-]/gu, '')
    .replace(/\s/g, '-');

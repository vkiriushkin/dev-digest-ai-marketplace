import { useEffect, useRef, useState, type ReactNode, type RefObject } from 'react';
import { parts, snippet, type Part } from '../search/highlight.ts';
import type { SearchResult } from '../search/search.ts';
import { dataUrl, fetchJson } from '../shared/load.tsx';
import { HOME, TypeLabel } from '../shared/Shell.tsx';
import { strings } from '../shared/strings.ts';
import type { ArtifactDetail } from '../shared/types.ts';

/** One artifact (AC-8), with the matched words (AC-9). */
export function Card({ result: { artifact, words, field } }: { result: SearchResult }) {
  const { path, type, name, plugin, description, keywords } = artifact;
  const card = useRef<HTMLElement>(null);
  const fullText = useFullText(path, field === 'text', card);
  const found = field === 'text' && fullText !== undefined ? snippet(fullText, words) : undefined;

  return (
    <article className="card" ref={card}>
      <div className="card-head">
        <TypeLabel type={type} />
        <span className="card-plugin muted break">{type === 'plugin' ? plugin : strings.catalog.inPlugin(plugin)}</span>
      </div>
      <h2 className="card-name mono break">
        <a href={`${HOME}${path}/`}>
          <Marked parts={parts(name, words)} />
        </a>
      </h2>
      <p className="card-description muted break">
        {description ? <Marked parts={parts(description, words)} /> : strings.noDescription}
      </p>
      {field === 'keywords' && (
        <Match label={strings.catalog.keywords}>
          <Marked parts={parts(keywords.join(', '), words)} />
        </Match>
      )}
      {found && (
        <Match label={strings.catalog.inTheText}>
          {found.cutStart && '…'}
          <Marked parts={found.parts} />
          {found.cutEnd && '…'}
        </Match>
      )}
    </article>
  );
}

/** Shows where the match is, when it is not in the name or the description. */
function Match({ label, children }: { label: string; children: ReactNode }) {
  return (
    <p className="card-match break">
      <strong>{label}</strong> {children}
    </p>
  );
}

const Marked = ({ parts }: { parts: Part[] }) =>
  parts.map(({ text, hit }, i) => (hit ? <mark key={i}>{text}</mark> : text));

/** The full texts that are already loaded, or are loading. */
const fullTexts = new Map<string, Promise<string>>();

function loadFullText(path: string): Promise<string> {
  let text = fullTexts.get(path);
  if (!text) {
    text = fetchJson<ArtifactDetail>(dataUrl(`${path}.json`)).then((detail) => detail.fullText);
    fullTexts.set(path, text);
    // The next search can try again.
    text.catch(() => fullTexts.delete(path));
  }
  return text;
}

/** Loads the full text when it is needed and the card is on the screen. Returns nothing before that. */
function useFullText(path: string, needed: boolean, card: RefObject<HTMLElement | null>): string | undefined {
  const [text, setText] = useState<string>();

  useEffect(() => {
    if (!needed || text !== undefined || !card.current) return;
    const observer = new IntersectionObserver((entries) => {
      if (!entries.some((entry) => entry.isIntersecting)) return;
      observer.disconnect();
      // After an error, the card stays without this line.
      loadFullText(path).then(setText, () => {});
    });
    observer.observe(card.current);
    return () => observer.disconnect();
  }, [path, needed, text, card]);

  return text;
}

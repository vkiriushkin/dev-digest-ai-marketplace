import { useEffect, useMemo, useRef, useState } from 'react';
import { parseQuery, readWordList, search, type WordList } from '../search/search.ts';
import {
  applyFilters,
  countOptions,
  MAX_QUERY_LENGTH,
  NO_FILTERS,
  readAddress,
  writeAddress,
  type View,
} from '../search/view.ts';
import { dataUrl, LoadFailed, Loading, useJson, useText } from '../shared/load.tsx';
import { strings } from '../shared/strings.ts';
import type { Catalog } from '../shared/types.ts';
import { Card } from './Card.tsx';
import { NoPlugins, NothingFound } from './Empty.tsx';
import { countSelected, Filters } from './Filters.tsx';

/** Safari blocks a page that changes its address too often. */
const ADDRESS_DELAY = 200;

export function CatalogPage() {
  const [view, setView] = useView();
  const field = useRef<HTMLInputElement>(null);

  const clear = () => {
    setView({ query: '', filters: NO_FILTERS });
    // The button disappears, so the keyboard focus needs a new place.
    field.current?.focus();
  };

  return (
    <>
      <div className="catalog-search">
        <h1>{strings.catalog.heading}</h1>
        <label htmlFor="query">{strings.catalog.searchLabel}</label>
        <input
          ref={field}
          id="query"
          type="search"
          autoComplete="off"
          maxLength={MAX_QUERY_LENGTH}
          placeholder={strings.catalog.searchPlaceholder}
          value={view.query}
          onChange={(event) => setView({ ...view, query: event.target.value })}
        />
      </div>
      <Content view={view} setView={setView} clear={clear} />
    </>
  );
}

interface ContentProps {
  view: View;
  setView: (view: View) => void;
  clear: () => void;
}

/** Everything that needs the data. */
function Content(props: ContentProps) {
  const catalog = useJson<Catalog>(dataUrl('catalog.json'));
  const words = useText(dataUrl('words.txt'));
  const wordList = useMemo(() => (words.state === 'ready' ? readWordList(words.data) : undefined), [words]);

  const failed = [catalog, words].filter((file) => file.state === 'failed');
  if (failed.length) return <LoadFailed retry={() => failed.forEach((file) => file.retry())} />;
  if (catalog.state !== 'ready' || !wordList) return <Loading />;
  if (!catalog.data.artifacts.length) return <NoPlugins />;
  return <Results catalog={catalog.data} wordList={wordList} {...props} />;
}

function Results({ catalog, wordList, view, setView, clear }: ContentProps & { catalog: Catalog; wordList: WordList }) {
  const { query, filters } = view;
  const found = useMemo(() => search(catalog, wordList, parseQuery(query)), [catalog, wordList, query]);
  const options = useMemo(() => countOptions(catalog.artifacts, found, filters), [catalog, found, filters]);
  const results = useMemo(() => applyFilters(found, filters), [found, filters]);

  return (
    <div className="catalog-columns">
      <Filters options={options} filters={filters} onChange={(filters) => setView({ ...view, filters })} />
      <section className="results" aria-label={strings.catalog.resultsLabel}>
        <div className="results-head">
          <p role="status">{strings.catalog.results(results.length)}</p>
          {/* Without results, the box below has this button. */}
          {results.length > 0 && (query || countSelected(filters) > 0) && (
            <button className="button" type="button" onClick={clear}>
              {strings.catalog.clear}
            </button>
          )}
        </div>
        {results.length ? (
          <div className="cards">
            {results.map((result) => (
              <Card key={result.artifact.path} result={result} />
            ))}
          </div>
        ) : (
          <NothingFound query={query} clear={clear} />
        )}
      </section>
    </div>
  );
}

/** The state of the page. The address always follows it, so that a visitor can copy the address (AC-11). */
function useView() {
  const [view, setView] = useState(() => readAddress(location.search));

  useEffect(() => {
    const write = () => {
      const address = location.pathname + writeAddress(view);
      if (address !== location.pathname + location.search) history.replaceState(null, '', address);
    };
    const timer = setTimeout(write, ADDRESS_DELAY);
    // The visitor can open a card before the delay ends. The Back button must return to the same list.
    addEventListener('pagehide', write);
    return () => {
      clearTimeout(timer);
      removeEventListener('pagehide', write);
    };
  }, [view]);

  return [view, setView] as const;
}

import { useEffect, useState } from 'react';
import { HOME, Message } from './Shell.tsx';
import { strings } from './strings.ts';
import type { MarketplaceInfo } from './types.ts';

export type Loaded<T> =
  | { state: 'loading' }
  | { state: 'ready'; data: T }
  | { state: 'failed'; retry: () => void };

/** The address of a data file, for example `dataUrl('catalog.json')` or `dataUrl(`${path}.json`)`. */
export const dataUrl = (file: string) => `${HOME}data/${file}`;

async function get(url: string, signal?: AbortSignal) {
  // GitHub Pages lets browsers keep a file for 10 minutes. `no-cache` asks the server each time (AC-2).
  const response = await fetch(url, { cache: 'no-cache', signal });
  if (!response.ok) throw new Error(`${url}: status ${response.status}`);
  return response;
}

/** Without React, for a file that a page loads later. A wrong `schema` is an error too. */
export async function fetchJson<T extends MarketplaceInfo>(url: string, signal?: AbortSignal): Promise<T> {
  const data = await (await get(url, signal)).json();
  // An old page can get new data after a publish.
  if (data?.schema !== 1) throw new Error(`${url}: unknown schema`);
  return data;
}

export async function fetchText(url: string, signal?: AbortSignal): Promise<string> {
  return (await get(url, signal)).text();
}

/** Loads `data/catalog.json` or the file of an artifact. */
export const useJson = <T extends MarketplaceInfo>(url: string): Loaded<T> => useLoad<T>(url, fetchJson);

/** Loads `data/words.txt`. */
export const useText = (url: string): Loaded<string> => useLoad(url, fetchText);

/** `load` must be the same function in each render. */
function useLoad<T>(url: string, load: (url: string, signal: AbortSignal) => Promise<T>): Loaded<T> {
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<{ url: string; attempt: number; loaded: Loaded<T> }>();

  useEffect(() => {
    const controller = new AbortController();
    const finish = (loaded: Loaded<T>) => {
      if (!controller.signal.aborted) setResult({ url, attempt, loaded });
    };
    load(url, controller.signal).then(
      (data) => finish({ state: 'ready', data }),
      () => finish({ state: 'failed', retry: () => setAttempt(attempt + 1) }),
    );
    return () => controller.abort();
  }, [url, attempt, load]);

  // A result of another address or of an earlier try is old.
  return result?.url === url && result.attempt === attempt ? result.loaded : { state: 'loading' };
}

export function Loading() {
  return (
    <p className="muted" role="status">
      {strings.loading}
    </p>
  );
}

/** Row 4 of AC-18. `heading` is `h1` when the page has no other content. */
export function LoadFailed({ retry, heading }: { retry: () => void; heading?: 'h1' | 'h2' }) {
  return (
    <div role="alert">
      <Message heading={heading} {...strings.loadFailed}>
        <button className="button" type="button" onClick={retry}>
          {strings.tryAgain}
        </button>
      </Message>
    </div>
  );
}

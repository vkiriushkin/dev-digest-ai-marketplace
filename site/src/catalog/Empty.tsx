import { Message, REPOSITORY_URL } from '../shared/Shell.tsx';
import { strings } from '../shared/strings.ts';

/** Row 1 of AC-18, with the request link of AC-19. */
export function NothingFound({ query, clear }: { query: string; clear: () => void }) {
  // Not `encodeURIComponent`: it throws an error for half of an emoji.
  const title = new URLSearchParams({ title: strings.requestTitle(query) });
  return (
    <Message {...strings.nothingFound}>
      <a className="button button-primary" href={`${REPOSITORY_URL}/issues/new?${title}`}>
        {strings.requestOnGitHub}
      </a>
      <button className="button" type="button" onClick={clear}>
        {strings.catalog.clear}
      </button>
    </Message>
  );
}

/** Row 2 of AC-18 */
export const NoPlugins = () => <Message {...strings.noPlugins} />;

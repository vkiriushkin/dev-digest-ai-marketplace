// The filters (AC-10) and the page address (AC-11). Pure functions: the page reads and changes the address itself.
import type { ArtifactSummary, ArtifactType } from '../shared/types.ts';
import type { SearchResult } from './search.ts';

/** The names are also the names in the address. */
export type FilterGroup = 'type' | 'plugin' | 'category';

/**
 * The selected values of each group. An empty list means that the group is not used. A value from an address can be
 * unknown, so `type` is also a list of texts.
 */
export type Filters = Readonly<Record<FilterGroup, readonly string[]>>;

/** What the visitor set: the address holds all of it. */
export interface View {
  query: string;
  filters: Filters;
}

export interface FilterOption {
  value: string;
  /** How many results the visitor gets from this value. */
  count: number;
}

/** The limit of the spec. Use it for `maxlength` too. */
export const MAX_QUERY_LENGTH = 200;

export const NO_FILTERS: Filters = { type: [], plugin: [], category: [] };

const GROUPS = Object.keys(NO_FILTERS) as FilterGroup[];

/** In the order of the design. */
const TYPES: readonly ArtifactType[] = ['plugin', 'skill', 'command', 'agent', 'hooks', 'mcp'];

/** Keeps the results that match one selected value in each used group. The order stays. */
export function applyFilters(results: readonly SearchResult[], filters: Filters): SearchResult[] {
  return results.filter(({ artifact }) => GROUPS.every((group) => passes(artifact, group, filters)));
}

/**
 * Returns the options of each group with their numbers. The options come from all artifacts, so they do not disappear
 * during a search. A number counts the search results that pass the other groups.
 * @param results the results of the search, before `applyFilters`
 */
export function countOptions(
  artifacts: readonly ArtifactSummary[],
  results: readonly SearchResult[],
  filters: Filters,
): Record<FilterGroup, FilterOption[]> {
  const count = (group: FilterGroup, values: Iterable<string>) => {
    const counts = new Map(Array.from(values, (value) => [value, 0]));
    const others = applyFilters(results, { ...filters, [group]: [] });
    for (const { artifact } of others) {
      const value = artifact[group];
      if (value !== undefined) counts.set(value, (counts.get(value) ?? 0) + 1);
    }
    return Array.from(counts, ([value, count]) => ({ value, count }));
  };
  const sorted = (group: FilterGroup) =>
    [...new Set(artifacts.flatMap((artifact) => artifact[group] ?? []))].sort(new Intl.Collator('en').compare);
  return {
    type: count('type', TYPES),
    plugin: count('plugin', sorted('plugin')),
    category: count('category', sorted('category')),
  };
}

/** Cuts a query at the limit. It never leaves half of an emoji. */
export function limitQuery(query: string): string {
  if (query.length <= MAX_QUERY_LENGTH) return query;
  return query.slice(0, MAX_QUERY_LENGTH).replace(/[\uD800-\uDBFF]$/, '');
}

/** @param address the part of the page address from `?`, for example `location.search` */
export function readAddress(address: string): View {
  const params = new URLSearchParams(address);
  const values = (group: FilterGroup) => [...new Set(params.getAll(group))].filter(Boolean);
  return {
    query: limitQuery(params.get('q') ?? ''),
    filters: { type: values('type'), plugin: values('plugin'), category: values('category') },
  };
}

/** Returns the part of the address from `?`, or an empty text when nothing is set. */
export function writeAddress({ query, filters }: View): string {
  const params = new URLSearchParams();
  if (query) params.set('q', limitQuery(query));
  for (const group of GROUPS) for (const value of filters[group]) params.append(group, value);
  return params.size ? `?${params}` : '';
}

const passes = (artifact: ArtifactSummary, group: FilterGroup, filters: Filters) =>
  !filters[group].length || filters[group].includes(artifact[group] ?? '');

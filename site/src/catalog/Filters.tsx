import { useId, useState } from 'react';
import type { FilterGroup, FilterOption, Filters as Selected } from '../search/view.ts';
import { strings } from '../shared/strings.ts';
import type { ArtifactType } from '../shared/types.ts';

const GROUPS: readonly FilterGroup[] = ['type', 'plugin', 'category'];

export const countSelected = (filters: Selected) => GROUPS.reduce((sum, group) => sum + filters[group].length, 0);

const labelOf = (group: FilterGroup, value: string) =>
  group === 'type' ? strings.catalog.typeOptions[value as ArtifactType] : value;

/** The three groups of checkboxes (AC-10). On a small screen, they are behind a button. */
export function Filters({
  options,
  filters,
  onChange,
}: {
  options: Record<FilterGroup, FilterOption[]>;
  filters: Selected;
  onChange: (filters: Selected) => void;
}) {
  const [open, setOpen] = useState(false);
  const id = useId();
  const { showFilters, hideFilters, filterGroups } = strings.catalog;

  const toggle = (group: FilterGroup, value: string) => {
    const old = filters[group];
    onChange({ ...filters, [group]: old.includes(value) ? old.filter((other) => other !== value) : [...old, value] });
  };

  return (
    <div className="filters">
      <button
        className="button filters-button"
        type="button"
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setOpen(!open)}
      >
        {(open ? hideFilters : showFilters)(countSelected(filters))}
      </button>
      <div id={id} className={`filters-groups ${open ? 'open' : ''}`}>
        {GROUPS.filter((group) => options[group].length).map((group) => (
          <fieldset key={group}>
            <legend>{filterGroups[group]}</legend>
            {options[group].map(({ value, count }) => (
              <label key={value}>
                <input
                  type="checkbox"
                  checked={filters[group].includes(value)}
                  onChange={() => toggle(group, value)}
                />
                <span className="filters-name break">{labelOf(group, value)}</span>{' '}
                <span className="filters-count muted">{count}</span>
              </label>
            ))}
          </fieldset>
        ))}
      </div>
    </div>
  );
}

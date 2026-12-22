import React, { useId, useState } from 'react';
import { CAMPUS_BUILDINGS, ITEM_CATEGORY_LABEL, categoryLabel } from '../../constants/catalog';
import { FOUND_PRESETS } from './searchParams';

const fieldClass =
  'w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500';

function withCurrent(options, current, label) {
  if (!current || options.some((o) => o.value === current)) return options;
  return [...options, { value: current, label: label(current) }];
}

const CATEGORY_OPTIONS = Object.entries(ITEM_CATEGORY_LABEL).map(([value, label]) => ({ value, label }));
const BUILDING_OPTIONS = CAMPUS_BUILDINGS.map((name) => ({ value: name, label: name }));

export default function ItemFilters({ search, onChange, onClear }) {
  const id = useId();
  const [keyword, setKeyword] = useState(search.keyword);
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(() => Boolean(search.category || search.location || search.found));

  
  const [syncedKeyword, setSyncedKeyword] = useState(search.keyword);
  if (syncedKeyword !== search.keyword) {
    setSyncedKeyword(search.keyword);
    setKeyword(search.keyword);
  }

  const submitKeyword = (event) => {
    event.preventDefault();
    onChange({ keyword: keyword.trim() });
  };

  const categories = withCurrent(CATEGORY_OPTIONS, search.category, categoryLabel);
  const buildings = withCurrent(BUILDING_OPTIONS, search.location, (v) => v);
  const activeFilterCount = Number(Boolean(search.category)) + Number(Boolean(search.location)) + Number(Boolean(search.found));
  const filtered = Boolean(search.keyword || activeFilterCount > 0);

  return (
    <form
      role="search"
      onSubmit={submitKeyword}
      className="bg-white border border-slate-200 rounded-2xl p-4 space-y-3 md:space-y-0 md:grid md:gap-3 md:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_minmax(0,1fr)_minmax(0,1fr)_auto] md:items-end"
    >
      <div>
        <label htmlFor={`${id}-keyword`} className="block text-xs font-semibold text-slate-600 mb-1">
          Keyword
        </label>
        <div className="flex gap-2">
          <input
            id={`${id}-keyword`}
            type="search"
            value={keyword}
            maxLength={200}
            onChange={(e) => setKeyword(e.target.value)}
            placeholder="e.g. wallet, calculator, hoodie"
            className={fieldClass}
          />
          <button type="submit" className="touch-target shrink-0 px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500">
            Search
          </button>
        </div>
      </div>

      <div className="flex items-center justify-between gap-2 md:hidden">
        <button
          type="button"
          aria-expanded={mobileFiltersOpen}
          aria-controls={`${id}-filter-panel`}
          onClick={() => setMobileFiltersOpen((open) => !open)}
          className="touch-target inline-flex items-center gap-2 px-3 py-2 rounded-lg border border-slate-300 bg-slate-50 text-xs font-semibold text-slate-700 hover:bg-slate-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
        >
          <span>{mobileFiltersOpen ? 'Hide filters' : 'Filters'}</span>
          {activeFilterCount > 0 && (
            <span className="inline-flex items-center justify-center min-w-[1.25rem] h-5 px-1.5 rounded-full bg-blue-600 text-white text-[11px]">
              {activeFilterCount}
            </span>
          )}
        </button>
        {filtered && (
          <button
            type="button"
            onClick={onClear}
            className="touch-target px-3 py-2 rounded-lg text-xs font-semibold text-slate-600 hover:bg-slate-100"
          >
            Clear all
          </button>
        )}
      </div>

      <div
        id={`${id}-filter-panel`}
        className={`${mobileFiltersOpen ? 'grid' : 'hidden'} gap-3 sm:grid-cols-2 md:contents`}
      >
        <div>
          <label htmlFor={`${id}-category`} className="block text-xs font-semibold text-slate-600 mb-1">
            Category
          </label>
          <select
            id={`${id}-category`}
            value={search.category}
            onChange={(e) => onChange({ category: e.target.value })}
            className={fieldClass}
          >
            <option value="">All categories</option>
            {categories.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label htmlFor={`${id}-location`} className="block text-xs font-semibold text-slate-600 mb-1">
            Building
          </label>
          <select
            id={`${id}-location`}
            value={search.location}
            onChange={(e) => onChange({ location: e.target.value })}
            className={fieldClass}
          >
            <option value="">All buildings</option>
            {buildings.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label htmlFor={`${id}-found`} className="block text-xs font-semibold text-slate-600 mb-1">
            Found
          </label>
          <select id={`${id}-found`} value={search.found} onChange={(e) => onChange({ found: e.target.value })} className={fieldClass}>
            <option value="">Any time</option>
            {FOUND_PRESETS.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
        </div>
      </div>

      <button
        type="button"
        onClick={onClear}
        disabled={!filtered}
        className="touch-target hidden md:inline-flex items-center px-3 py-2 rounded-lg text-sm font-semibold text-slate-600 hover:bg-slate-100 disabled:opacity-40 disabled:hover:bg-transparent"
      >
        Clear
      </button>
    </form>
  );
}

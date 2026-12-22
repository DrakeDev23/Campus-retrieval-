import React, { useId, useState } from 'react';
import { ITEM_CATEGORY_LABEL } from '../../constants/catalog';
import { LOST_ITEM_STATUS_LABEL } from '../../constants/enums';
import { fieldClass, labelClass, primaryButton, secondaryButton } from '../../components/ui/styles';

/** Search and filter bar shared by the student page and the admin page. `statuses` adds a status filter. */
export default function LostItemFilters({ filters, onChange, onClear, statuses = null }) {
  const id = useId();
  const [draft, setDraft] = useState(filters.keyword);
  const [synced, setSynced] = useState(filters.keyword);
  if (synced !== filters.keyword) {
    setSynced(filters.keyword);
    setDraft(filters.keyword);
  }
  const filtered = Boolean(filters.keyword || filters.category || filters.status);

  return (
    <form
      role="search"
      aria-label="Search lost items"
      onSubmit={(e) => {
        e.preventDefault();
        onChange({ keyword: draft.trim() });
      }}
      className="grid gap-3 rounded-2xl border border-slate-200 bg-white p-4 md:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_auto] md:items-end"
    >
      <div>
        <label htmlFor={`${id}-keyword`} className={labelClass}>
          Keyword
        </label>
        <input
          id={`${id}-keyword`}
          type="search"
          value={draft}
          maxLength={200}
          onChange={(e) => setDraft(e.target.value)}
          placeholder="e.g. backpack, keys, library"
          className={fieldClass}
        />
      </div>
      <div>
        <label htmlFor={`${id}-category`} className={labelClass}>
          Category
        </label>
        <select id={`${id}-category`} value={filters.category} onChange={(e) => onChange({ category: e.target.value })} className={fieldClass}>
          <option value="">All categories</option>
          {Object.entries(ITEM_CATEGORY_LABEL).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
      </div>
      {statuses && (
        <div>
          <label htmlFor={`${id}-status`} className={labelClass}>
            Status
          </label>
          <select id={`${id}-status`} value={filters.status} onChange={(e) => onChange({ status: e.target.value })} className={fieldClass}>
            <option value="">All statuses</option>
            {statuses.map((s) => (
              <option key={s} value={s}>
                {LOST_ITEM_STATUS_LABEL[s]}
              </option>
            ))}
          </select>
        </div>
      )}
      <div className="flex gap-2">
        <button type="submit" className={primaryButton}>
          Search
        </button>
        {filtered && (
          <button type="button" onClick={onClear} className={secondaryButton}>
            Clear
          </button>
        )}
      </div>
    </form>
  );
}

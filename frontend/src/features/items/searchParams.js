import { PAGINATION } from '../../constants/enums';

export const SEARCH_KEYS = Object.freeze(['keyword', 'category', 'location', 'found', 'page']);

/** "Found within" presets (PM spec DEV-103). `found` in the URL is the preset key, so links stay valid over time. */
export const FOUND_PRESETS = Object.freeze([
  { value: 'today', label: 'Today', days: 0 },
  { value: '3d', label: 'Past 3 days', days: 3 },
  { value: 'week', label: 'Past week', days: 7 },
]);

const toIsoDate = (date) =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;

/** Start date (YYYY-MM-DD, local time) for a preset key, or undefined for "all time" or an unknown key. */
export function foundFromDate(found, now = new Date()) {
  const preset = FOUND_PRESETS.find((p) => p.value === found);
  if (!preset) return undefined;
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate() - preset.days);
  return toIsoDate(start);
}

const MAX_TEXT_LENGTH = 200;

function readText(searchParams, key) {
  return (searchParams.get(key) || '').trim().slice(0, MAX_TEXT_LENGTH);
}

export function readItemSearch(searchParams) {
  const page = Number(searchParams.get('page'));
  return {
    keyword: readText(searchParams, 'keyword'),
    category: readText(searchParams, 'category'),
    location: readText(searchParams, 'location'),
    found: FOUND_PRESETS.some((p) => p.value === searchParams.get('found')) ? searchParams.get('found') : '',
    page: Number.isInteger(page) && page >= 1 ? page : PAGINATION.DEFAULT_PAGE,
  };
}

export function toSearchParams(search) {
  const params = new URLSearchParams();
  if (search.keyword) params.set('keyword', search.keyword);
  if (search.category) params.set('category', search.category);
  if (search.location) params.set('location', search.location);
  if (search.found) params.set('found', search.found);
  if (search.page && search.page !== PAGINATION.DEFAULT_PAGE) params.set('page', String(search.page));
  return params;
}

export const hasActiveFilters = (search) => Boolean(search.keyword || search.category || search.location || search.found);

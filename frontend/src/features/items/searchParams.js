import { PAGINATION } from '../../constants/enums';

export const SEARCH_KEYS = Object.freeze(['keyword', 'category', 'location', 'page']);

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
    page: Number.isInteger(page) && page >= 1 ? page : PAGINATION.DEFAULT_PAGE,
  };
}

export function toSearchParams(search) {
  const params = new URLSearchParams();
  if (search.keyword) params.set('keyword', search.keyword);
  if (search.category) params.set('category', search.category);
  if (search.location) params.set('location', search.location);
  if (search.page && search.page !== PAGINATION.DEFAULT_PAGE) params.set('page', String(search.page));
  return params;
}

export const hasActiveFilters = (search) => Boolean(search.keyword || search.category || search.location);

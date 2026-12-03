import { describe, expect, it } from 'vitest';
import { hasActiveFilters, readItemSearch, toSearchParams } from './searchParams.js';

describe('item search params', () => {
  it('sanitises page and trims and caps text', () => {
    const search = readItemSearch(new URLSearchParams({ page: '-3', keyword: `  ${'a'.repeat(300)} ` }));
    expect(search.page).toBe(1);
    expect(search.keyword).toHaveLength(200);
    expect(readItemSearch(new URLSearchParams({ page: 'abc' })).page).toBe(1);
    expect(readItemSearch(new URLSearchParams({ page: '4' })).page).toBe(4);
  });

  it('round-trips filters and omits defaults', () => {
    const params = toSearchParams({ keyword: 'phone', category: '', location: 'library', page: 1 });
    expect(params.toString()).toBe('keyword=phone&location=library');
    expect(hasActiveFilters({ keyword: '', category: '', location: '' })).toBe(false);
  });
});

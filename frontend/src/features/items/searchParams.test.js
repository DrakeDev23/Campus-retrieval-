import { describe, expect, it } from 'vitest';
import { foundFromDate, hasActiveFilters, readItemSearch, toSearchParams } from './searchParams.js';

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

  it('keeps only known "found within" presets and counts them as an active filter', () => {
    expect(readItemSearch(new URLSearchParams({ found: 'week' })).found).toBe('week');
    expect(readItemSearch(new URLSearchParams({ found: 'yesterday-ish' })).found).toBe('');
    expect(toSearchParams({ keyword: '', category: '', location: '', found: '3d', page: 1 }).toString()).toBe('found=3d');
    expect(hasActiveFilters({ keyword: '', category: '', location: '', found: 'today' })).toBe(true);
  });

  it('turns a preset into a local start date', () => {
    const now = new Date(2026, 0, 10, 15, 30);
    expect(foundFromDate('today', now)).toBe('2026-01-10');
    expect(foundFromDate('3d', now)).toBe('2026-01-07');
    expect(foundFromDate('week', now)).toBe('2026-01-03');
    expect(foundFromDate('', now)).toBeUndefined();
  });
});

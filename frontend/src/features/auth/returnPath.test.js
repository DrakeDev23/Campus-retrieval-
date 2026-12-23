import { describe, expect, it } from 'vitest';
import { catalogBackPath, safeReturnPath } from './returnPath.js';

describe('safeReturnPath', () => {
  it('accepts same-origin paths with their query and hash', () => {
    expect(safeReturnPath('/reports/new?type=found#form')).toBe('/reports/new?type=found#form');
  });

  it('rejects external URLs and non-paths', () => {
    expect(safeReturnPath('https://evil.example/login')).toBeNull();
    expect(safeReturnPath('//evil.example/login')).toBeNull();
    expect(safeReturnPath('login')).toBeNull();
  });

  it('rejects paths that only become external after normalization', () => {
    for (const value of ['/.//evil.example', '/x/..//evil.example/login', '/./\\\\evil.example', '/%2e//evil.example', '/\\evil.example']) {
      expect(safeReturnPath(value), value).toBeNull();
    }
  });
});

describe('catalogBackPath', () => {
  it('returns the chosen catalog for item actions', () => {
    expect(catalogBackPath('/browse-found-items/item-1/claim')).toEqual({
      to: '/browse-found-items',
      label: 'Back to Found Items Catalog',
    });
    expect(catalogBackPath('/lost-items/new')).toEqual({
      to: '/lost-items',
      label: 'Back to Lost Items Catalog',
    });
  });

  it('returns the lost catalog for found/lost report actions', () => {
    expect(catalogBackPath('/reports/new?type=found')).toEqual({
      to: '/lost-items',
      label: 'Back to Lost Items Catalog',
    });
    expect(catalogBackPath('/reports/new?type=lost')).toEqual({
      to: '/lost-items',
      label: 'Back to Lost Items Catalog',
    });
  });

  it('returns the catalog hub for other catalog paths and null when there is no catalog context', () => {
    expect(catalogBackPath('/catalog')).toEqual({ to: '/catalog', label: 'Back to Item Catalog' });
    expect(catalogBackPath('/claims/c1')).toBeNull();
    expect(catalogBackPath(null)).toBeNull();
  });
});

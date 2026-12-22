import { beforeEach, describe, expect, it, vi } from 'vitest';
import { loadPage } from './lazyPage.js';

beforeEach(() => window.localStorage.clear());

describe('loadPage', () => {
  it('returns the page module', async () => {
    const reload = vi.fn();
    await expect(loadPage(async () => ({ default: 'Page' }), reload)).resolves.toEqual({ default: 'Page' });
    expect(reload).not.toHaveBeenCalled();
  });

  it('reloads once when the page file is gone, then lets the error through', async () => {
    const reload = vi.fn();
    const gone = () => Promise.reject(new Error('404'));
    loadPage(gone, reload);
    await vi.waitFor(() => expect(reload).toHaveBeenCalledTimes(1));
    await expect(loadPage(gone, reload)).rejects.toThrow('404');
    expect(reload).toHaveBeenCalledTimes(1);
  });
});

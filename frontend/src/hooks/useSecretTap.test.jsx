import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { resetSecretTaps, useSecretTap } from './useSecretTap';

describe('useSecretTap', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-01-01T00:00:00Z'));
    resetSecretTaps();
  });
  afterEach(() => vi.useRealTimers());

  const setup = (options = {}) => {
    const onTrigger = vi.fn();
    const { result } = renderHook(() => useSecretTap({ taps: 5, windowMs: 3000, onTrigger, ...options }));
    const tap = (waitMs = 0) => {
      vi.advanceTimersByTime(waitMs);
      let fired;
      act(() => {
        fired = result.current({ type: 'click' });
      });
      return fired;
    };
    return { onTrigger, tap };
  };

  it('does not trigger after 4 quick taps', () => {
    const { onTrigger, tap } = setup();
    for (let i = 0; i < 4; i += 1) expect(tap(200)).toBe(false);
    expect(onTrigger).not.toHaveBeenCalled();
  });

  it('triggers on the 5th tap inside the window, and only on that tap', () => {
    const { onTrigger, tap } = setup();
    const results = [0, 1, 2, 3, 4].map(() => tap(500));
    expect(results).toEqual([false, false, false, false, true]);
    expect(onTrigger).toHaveBeenCalledTimes(1);
  });

  it('does not trigger when the 5 taps are spread past the window', () => {
    const { onTrigger, tap } = setup();
    [0, 1000, 1000, 1500, 500].forEach((wait) => tap(wait)); // t = 0, 1.0, 2.0, 3.5, 4.0 s: 4 taps in the last 3 s
    expect(onTrigger).not.toHaveBeenCalled();
  });

  it('resets after a trigger: the next 5 taps are needed again', () => {
    const { onTrigger, tap } = setup();
    for (let i = 0; i < 5; i += 1) tap(100);
    expect(onTrigger).toHaveBeenCalledTimes(1);
    for (let i = 0; i < 4; i += 1) expect(tap(100)).toBe(false);
    expect(tap(100)).toBe(true);
    expect(onTrigger).toHaveBeenCalledTimes(2);
  });

  it('forgets taps older than the window', () => {
    const { onTrigger, tap } = setup();
    for (let i = 0; i < 4; i += 1) tap(100);
    tap(3500); // the first four have expired
    expect(onTrigger).not.toHaveBeenCalled();
  });

  it('shares the count between components that use the same key', () => {
    const onTrigger = vi.fn();
    const a = renderHook(() => useSecretTap({ key: 'logo', onTrigger })).result;
    const b = renderHook(() => useSecretTap({ key: 'logo', onTrigger })).result; // e.g. the logo on the next page
    for (let i = 0; i < 3; i += 1) a.current();
    expect(b.current()).toBe(false);
    expect(b.current()).toBe(true);
    expect(onTrigger).toHaveBeenCalledTimes(1);
  });
});

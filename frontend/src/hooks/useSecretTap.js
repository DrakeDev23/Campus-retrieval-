import { useCallback, useEffect, useRef } from 'react';

// Tap timestamps for hooks that pass a `key`. Module-level on purpose: the logo is rendered by
// different layouts, and a click on it navigates to another page (and another logo instance)
// between taps, so the count must outlive any single component.
const sharedTaps = new Map();

/**
 * Counts rapid taps and fires `onTrigger` on the last one. Convenience only, never security:
 * whatever it unlocks must enforce its own authorization.
 *
 * `register(event)` records one tap and returns true when this tap completed the sequence
 * (`taps` taps inside any window of `windowMs`). The counter is cleared on a trigger. Callers
 * keep their normal behaviour for every other tap and skip it (e.g. `event.preventDefault()`)
 * only when `register` returns true.
 */
export function useSecretTap({ taps = 5, windowMs = 3000, onTrigger, key } = {}) {
  const localTaps = useRef([]);
  const onTriggerRef = useRef(onTrigger);
  useEffect(() => {
    onTriggerRef.current = onTrigger;
  });

  return useCallback(
    (event) => {
      const now = Date.now();
      const log = key ? sharedTaps.get(key) || [] : localTaps.current;
      const recent = log.filter((t) => now - t < windowMs);
      recent.push(now);

      if (recent.length >= taps) {
        if (key) sharedTaps.delete(key);
        else localTaps.current = [];
        onTriggerRef.current?.(event);
        return true;
      }
      if (key) sharedTaps.set(key, recent);
      else localTaps.current = recent;
      return false;
    },
    [taps, windowMs, key],
  );
}

/** Test helper: forget all shared tap logs. */
export function resetSecretTaps() {
  sharedTaps.clear();
}

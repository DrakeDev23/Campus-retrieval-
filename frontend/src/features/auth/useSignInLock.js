import { useCallback, useEffect, useState } from 'react';
import { safeStorage } from '../../utils/safeStorage';

export const MAX_FAILURES = 5;
export const LOCK_MS = 5 * 60 * 1000;
const FORGET_AFTER_MS = 15 * 60 * 1000; // old mistakes do not add up over a day
const KEY = 'admin-sign-in-lock';
const NONE = { failures: 0, lastAt: 0, lockedUntil: 0 };
let memory = null; // used only when the browser blocks storage

function read() {
  try {
    const saved = { ...NONE, ...JSON.parse(safeStorage.get(KEY) ?? memory) };
    const now = Date.now();
    // Nothing valid lies further ahead than one lock: guards against a clock that was changed.
    if (![saved.failures, saved.lastAt, saved.lockedUntil].every(Number.isFinite) || saved.lockedUntil > now + LOCK_MS || saved.lastAt > now) return NONE;
    if (saved.lockedUntil ? saved.lockedUntil <= now : now - saved.lastAt > FORGET_AFTER_MS) return NONE;
    return saved;
  } catch {
    return NONE;
  }
}

export function clearSignInLock() {
  memory = null;
  safeStorage.remove(KEY);
}

/**
 * Locks the administrator form for five minutes after five rejected sign-ins in this browser. It survives a reload and
 * is shared between tabs. It is only a deterrent: passwords go from the browser straight to Clerk, so a script can skip
 * this page. Clerk's own account lockout (Dashboard > Protect > Sign-in security) is what stops that.
 */
export function useSignInLock() {
  const [state, setState] = useState(read);
  const [now, setNow] = useState(Date.now);
  const remainingMs = Math.max(0, state.lockedUntil - now);
  const locked = remainingMs > 0;

  useEffect(() => {
    const onStorage = (e) => {
      if (e.key !== KEY && e.key !== null) return;
      setNow(Date.now());
      setState(read());
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  useEffect(() => {
    if (!locked) return undefined;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [locked]);

  /** Records one rejected sign-in. `lockNow` is for when Clerk itself says the account is locked. */
  const recordFailure = useCallback((lockNow = false) => {
    const at = Date.now();
    const failures = read().failures + 1;
    const next = { failures, lastAt: at, lockedUntil: lockNow || failures >= MAX_FAILURES ? at + LOCK_MS : 0 };
    const text = JSON.stringify(next);
    memory = safeStorage.set(KEY, text) ? null : text;
    setNow(at);
    setState(next);
  }, []);

  return { locked, remainingMs, recordFailure };
}

export function formatRemaining(ms) {
  const seconds = Math.ceil(ms / 1000);
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}

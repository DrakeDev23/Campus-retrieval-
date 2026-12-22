import { lazy } from 'react';
import { safeStorage } from '../utils/safeStorage';

const RELOADED_KEY = 'campus-retrieval:chunk-reload';

/**
 * A page loaded when it is first opened. After a new release the old page files are gone from the server, so a tab
 * that was open during the release cannot load one: reload once to get the new version. If it still fails (offline),
 * the error reaches ErrorBoundary instead of reloading forever.
 */
export function loadPage(load, reload = () => window.location.reload()) {
  return load().then(
    (module) => {
      safeStorage.remove(RELOADED_KEY);
      return module;
    },
    (error) => {
      if (safeStorage.get(RELOADED_KEY)) {
        safeStorage.remove(RELOADED_KEY);
        throw error;
      }
      safeStorage.set(RELOADED_KEY, '1');
      if (!safeStorage.get(RELOADED_KEY)) throw error; // storage is blocked: no way to stop a reload loop
      reload();
      return new Promise(() => {});
    },
  );
}

export const lazyPage = (load) => lazy(() => loadPage(load));

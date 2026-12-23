import { ROUTES } from '../../routes/paths.js';

export function safeReturnPath(value) {
  if (typeof value !== 'string' || !value.startsWith('/')) return null;
  try {
    const resolved = new URL(value, window.location.origin);
    if (resolved.origin !== window.location.origin) return null;
    // "/.//evil.example" is same-origin here but normalizes to "//evil.example", which browsers read as another site
    // (the router throws on it, so a crafted sign-in link would crash the app).
    if (resolved.pathname.startsWith('//')) return null;
    return resolved.pathname + resolved.search + resolved.hash;
  } catch {
    return null;
  }
}

/** Where the auth pages' back link goes when sign-in was required by a catalog action. */
export function catalogBackPath(value) {
  const returnTo = safeReturnPath(value);
  if (!returnTo) return null;
  const url = new URL(returnTo, window.location.origin);
  const { pathname } = url;
  if (pathname === ROUTES.lostItems || pathname.startsWith(`${ROUTES.lostItems}/`)) {
    return { to: ROUTES.lostItems, label: 'Back to Lost Items Catalog' };
  }
  if (pathname === ROUTES.items || pathname.startsWith(`${ROUTES.items}/`)) {
    return { to: ROUTES.items, label: 'Back to Found Items Catalog' };
  }
  if (pathname === ROUTES.reportNew) {
    const type = url.searchParams.get('type');
    return type === 'found' || type === 'lost'
      ? { to: ROUTES.lostItems, label: 'Back to Lost Items Catalog' }
      : { to: ROUTES.catalog, label: 'Back to Item Catalog' };
  }
  if (pathname === ROUTES.catalog) return { to: ROUTES.catalog, label: 'Back to Item Catalog' };
  return null;
}



export function safeReturnPath(value) {
  if (typeof value !== 'string' || !value.startsWith('/')) return null;
  try {
    const resolved = new URL(value, window.location.origin);
    return resolved.origin === window.location.origin ? resolved.pathname + resolved.search + resolved.hash : null;
  } catch {
    return null;
  }
}

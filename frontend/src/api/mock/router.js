import { MockHttpError, errorBody, forbidden, notFound, unauthorized } from './http.js';
import { resolveUserFromToken } from './identity.js';

const routes = [];

export function registerRoutes(list) {
  for (const route of list) {
    const names = [];
    const pattern = new RegExp(
      `^${route.path.replace(/:([a-z_]+)/g, (_, name) => {
        names.push(name);
        return '([^/]+)';
      })}$`,
    );
    routes.push({ ...route, pattern, names });
  }
}

function match(method, path) {
  let pathMatched = false;
  for (const route of routes) {
    const m = route.pattern.exec(path);
    if (!m) continue;
    pathMatched = true;
    if (route.method !== method) continue;
    const params = Object.fromEntries(route.names.map((n, i) => [n, decodeURIComponent(m[i + 1])]));
    return { route, params };
  }
  return { route: null, pathMatched };
}

export async function dispatch({ method, path, query, json, formData, token }) {
  try {
    const { route, params, pathMatched } = match(method, path);
    if (!route) {
      if (pathMatched) {
        return { status: 405, body: { error: { code: 'METHOD_NOT_ALLOWED', message: `${method} is not supported on ${path}.` } } };
      }
      throw notFound(`No mock route for ${method} ${path}. It is not defined in api-design.md or not built yet.`);
    }

    let user = null;
    if (!route.public) {
      user = resolveUserFromToken(token);
      if (!user) throw unauthorized();
      if (!user.is_active) throw forbidden('This account is deactivated.');
      if (route.roles && !route.roles.includes(user.role)) throw forbidden();
    }

    return await route.handler({ params, query: query || {}, json, formData, user });
  } catch (err) {
    if (err instanceof MockHttpError) return { status: err.status, body: errorBody(err) };
    console.error('[mock api] handler error', err);
    return { status: 500, body: { error: { code: 'INTERNAL_ERROR', message: 'Unexpected mock server error.' } } };
  }
}

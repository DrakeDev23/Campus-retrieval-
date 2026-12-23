import { ApiError, NETWORK_ERROR_STATUS, toApiError } from './errors.js';

export function createApiClient({ transport }) {
  let getToken = async () => null;

  function setTokenGetter(fn) {
    getToken = typeof fn === 'function' ? fn : async () => null;
  }

  async function send(method, path, { query, json, formData, signal }, token) {
    try {
      return await transport({ method, path, query, json, formData, token, signal });
    } catch (err) {
      if (err?.name === 'AbortError') throw err;
      throw new ApiError({
        status: NETWORK_ERROR_STATUS,
        message: 'Could not reach the server. Check your connection and try again.',
      });
    }
  }

  async function request(method, path, { query, json, formData, signal, anonymousFallback = false } = {}) {
    const token = await getToken();
    let result = await send(method, path, { query, json, formData, signal }, token);

    // Public catalog pages must still open when a browser holds an expired token: retry the read as a visitor.
    if (result.status === 401 && anonymousFallback && token) {
      result = await send(method, path, { query, json, formData, signal }, null);
    }

    if (result.status >= 200 && result.status < 300) return result.body;
    throw toApiError(result.status, result.body);
  }

  return {
    setTokenGetter,
    get: (path, opts) => request('GET', path, opts),
    post: (path, opts) => request('POST', path, opts),
    patch: (path, opts) => request('PATCH', path, opts),
    delete: (path, opts) => request('DELETE', path, opts),
  };
}

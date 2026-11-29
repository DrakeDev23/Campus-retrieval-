export class ApiError extends Error {
  constructor({ status, code, message, details }) {
    super(message || `Request failed with status ${status}`);
    this.name = 'ApiError';
    this.status = status;
    this.code = code || null;
    this.details = details ?? null;
  }
}

export const NETWORK_ERROR_STATUS = 0;

export function toApiError(status, body) {
  if (body && typeof body === 'object') {
    if (body.error && typeof body.error === 'object') {
      return new ApiError({
        status,
        code: body.error.code,
        message: body.error.message,
        details: body.error.details,
      });
    }
    if ('detail' in body) {
      const detail = body.detail;
      const message = typeof detail === 'string' ? detail : 'The request could not be processed.';
      return new ApiError({ status, message, details: typeof detail === 'string' ? null : detail });
    }
  }
  return new ApiError({ status });
}

export const isApiError = (err) => err instanceof ApiError;


export class MockHttpError extends Error {
  constructor(status, code, message, details) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export const ok = (body) => ({ status: 200, body });
export const created = (body) => ({ status: 201, body });
export const noContent = () => ({ status: 204, body: null });

export const badRequest = (message = 'The request is invalid.', details) =>
  new MockHttpError(400, 'BAD_REQUEST', message, details);
export const unauthorized = (message = 'Authentication is required.') =>
  new MockHttpError(401, 'UNAUTHORIZED', message);
export const forbidden = (message = 'You do not have permission to perform this action.', details) =>
  new MockHttpError(403, 'FORBIDDEN', message, details);
export const notFound = (message = 'The requested resource was not found.', details) =>
  new MockHttpError(404, 'NOT_FOUND', message, details);
export const conflict = (message, details) => new MockHttpError(409, 'CONFLICT', message, details);
export const unprocessable = (message, details) =>
  new MockHttpError(422, 'VALIDATION_ERROR', message, details);
export const payloadTooLarge = (message = 'Photos must be 5 MB or smaller.') =>
  new MockHttpError(413, 'CONTENT_TOO_LARGE', message);
export const unsupportedMediaType = (message = 'Only JPEG, PNG and WebP images are accepted.') =>
  new MockHttpError(415, 'UNSUPPORTED_MEDIA_TYPE', message);

export function errorBody(err) {
  return {
    error: {
      code: err.code,
      message: err.message,
      ...(err.details ? { details: err.details } : {}),
    },
  };
}

export class HttpError extends Error {
  constructor(status, message, code = 'request_failed', details = undefined) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export const badRequest = (message, code = 'invalid_input', details) =>
  new HttpError(400, message, code, details);
export const unauthorized = (message = 'Authentication required', code = 'unauthorized') =>
  new HttpError(401, message, code);
export const forbidden = (message = 'You do not have permission for this action', code = 'forbidden') =>
  new HttpError(403, message, code);
export const notFound = (message = 'Record not found', code = 'not_found') =>
  new HttpError(404, message, code);
export const conflict = (message, code = 'conflict') => new HttpError(409, message, code);
export const tooMany = (message, code = 'rate_limited') => new HttpError(429, message, code);

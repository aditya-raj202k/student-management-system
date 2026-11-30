import { config } from '../config.js';
import { HttpError } from '../utils/errors.js';

export function notFoundHandler(req, res) {
  if (req.originalUrl?.startsWith('/api/') || req.path.startsWith('/api/')) {
    return res.status(404).json({ ok: false, error: { code: 'not_found', message: 'Endpoint not found' } });
  }
  return res.status(404).type('html').send('<!doctype html><title>Not found</title><h1>Page not found</h1><a href="/">Return home</a>');
}

export function errorHandler(error, _req, res, _next) {
  if (res.headersSent) return;
  if (error instanceof SyntaxError && error.status === 400) {
    return res.status(400).json({
      ok: false,
      error: { code: 'invalid_json', message: 'Request body must be valid JSON.' },
    });
  }
  if (error?.name === 'MulterError') {
    const message = error.code === 'LIMIT_FILE_SIZE'
      ? 'The upload must be 2 MB or smaller.'
      : 'The upload could not be processed.';
    return res.status(400).json({
      ok: false,
      error: { code: 'upload_invalid', message, details: { photo_file: message } },
    });
  }
  const status = error instanceof HttpError ? error.status : 500;
  const code = error instanceof HttpError ? error.code : 'server_error';
  const message =
    error instanceof HttpError
      ? error.message
      : config.isProduction
        ? 'Something went wrong. Please try again.'
        : error.message || 'Something went wrong.';
  const body = { ok: false, error: { code, message } };
  if (error instanceof HttpError && error.details) body.error.details = error.details;
  if (status >= 500) console.error('[server-error]', error);
  res.status(status).json(body);
}

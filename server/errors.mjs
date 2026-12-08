export class AppError extends Error {
  constructor(message, status = 400, code = 'REQUEST_ERROR') {
    super(message);
    this.name = 'AppError';
    this.status = status;
    this.code = code;
  }
}

export function normalizeError(error) {
  if (error instanceof AppError) return { status: error.status, code: error.code, message: error.message };
  if (error?.name === 'AbortError') return { status: 504, code: 'UPSTREAM_TIMEOUT', message: 'The connected service did not respond in time. Retry the request.' };
  return { status: 500, code: 'INTERNAL_ERROR', message: 'The request could not be completed. Check the local server output and try again.' };
}

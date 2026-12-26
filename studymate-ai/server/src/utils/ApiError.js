/** Operational error with an HTTP status that is safe to show to the client. */
export class ApiError extends Error {
  constructor(status, message, { code, details } = {}) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code ?? defaultCode(status);
    this.details = details;
  }

  static badRequest(message = 'Bad request', details) {
    return new ApiError(400, message, { details });
  }
  static unauthorized(message = 'Authentication required', code = 'UNAUTHORIZED') {
    return new ApiError(401, message, { code });
  }
  static forbidden(message = 'You do not have access to this resource') {
    return new ApiError(403, message);
  }
  static notFound(resource = 'Resource') {
    return new ApiError(404, `${resource} not found`);
  }
  static conflict(message, details) {
    return new ApiError(409, message, { details });
  }
  static unprocessable(message, details) {
    return new ApiError(422, message, { details });
  }
  static aiUnavailable(message = 'The AI service is not configured. Set GROQ_API_KEY and GROQ_MODEL in server/.env to enable AI features.') {
    return new ApiError(503, message, { code: 'AI_NOT_CONFIGURED' });
  }
  static aiFailed(message = 'The AI service could not complete this request. Please try again.') {
    return new ApiError(502, message, { code: 'AI_REQUEST_FAILED' });
  }
}

function defaultCode(status) {
  return (
    {
      400: 'BAD_REQUEST',
      401: 'UNAUTHORIZED',
      403: 'FORBIDDEN',
      404: 'NOT_FOUND',
      409: 'CONFLICT',
      413: 'PAYLOAD_TOO_LARGE',
      422: 'UNPROCESSABLE',
      429: 'RATE_LIMITED',
      502: 'BAD_GATEWAY',
      503: 'SERVICE_UNAVAILABLE',
    }[status] ?? 'ERROR'
  );
}

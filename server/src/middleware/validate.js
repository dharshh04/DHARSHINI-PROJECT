import { ApiError } from '../utils/ApiError.js';
import { formatZodIssues } from './error.js';

/**
 * Validate req.body / req.query / req.params against zod schemas.
 * Parsed (coerced, stripped) values are stored on req.valid.{body,query,params}.
 */
export function validate({ body, query, params } = {}) {
  return (req, _res, next) => {
    req.valid = req.valid ?? {};
    for (const [key, schema] of Object.entries({ params, query, body })) {
      if (!schema) continue;
      const result = schema.safeParse(req[key] ?? {});
      if (!result.success) {
        return next(new ApiError(400, 'Some fields are invalid', { code: 'VALIDATION_ERROR', details: formatZodIssues(result.error) }));
      }
      req.valid[key] = result.data;
    }
    next();
  };
}

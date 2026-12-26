/**
 * Consistent response envelope:
 *   success → { success: true, data, meta? , message? }
 *   error   → { success: false, error: { code, message, details? } }  (see middleware/error.js)
 */
export function ok(res, data, { status = 200, meta, message } = {}) {
  const body = { success: true, data };
  if (meta) body.meta = meta;
  if (message) body.message = message;
  return res.status(status).json(body);
}

export function created(res, data, message) {
  return ok(res, data, { status: 201, message });
}

export function noContent(res) {
  return res.status(204).end();
}

/** Parse ?page & ?pageSize into Prisma skip/take with sane limits. */
export function getPagination(query, { defaultSize = 20, maxSize = 100 } = {}) {
  const page = Math.max(1, Number.parseInt(query.page, 10) || 1);
  const pageSize = Math.min(maxSize, Math.max(1, Number.parseInt(query.pageSize, 10) || defaultSize));
  return { page, pageSize, skip: (page - 1) * pageSize, take: pageSize };
}

export function paginationMeta({ page, pageSize }, total) {
  return { page, pageSize, total, totalPages: Math.max(1, Math.ceil(total / pageSize)) };
}

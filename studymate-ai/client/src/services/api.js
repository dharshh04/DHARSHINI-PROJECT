import axios from 'axios';

export const api = axios.create({
  baseURL: import.meta.env.VITE_API_URL || '/api',
  withCredentials: true,
  timeout: 90_000,
  headers: { 'Content-Type': 'application/json' },
});

let onUnauthorized = null;
/** Registered by AuthContext so an expired session signs the student out everywhere. */
export function setUnauthorizedHandler(fn) {
  onUnauthorized = fn;
}

api.interceptors.response.use(
  (res) => res,
  async (error) => {
    // File downloads use responseType "blob", so a JSON error body arrives as a Blob: parse it back.
    const body = error.response?.data;
    if (typeof Blob !== 'undefined' && body instanceof Blob && body.type.includes('json')) {
      try {
        error.response.data = JSON.parse(await body.text());
      } catch {
        /* keep the raw body; getErrorMessage falls back to its default text */
      }
    }
    const status = error.response?.status;
    const code = error.response?.data?.error?.code;
    const url = error.config?.url ?? '';
    if (status === 401 && !url.startsWith('/auth/login') && !url.startsWith('/auth/me') && onUnauthorized) {
      onUnauthorized(code);
    }
    return Promise.reject(error);
  }
);

/** Unwrap { success, data, meta } responses. */
export const unwrap = (res) => res.data.data;
export const unwrapWithMeta = (res) => ({ data: res.data.data, meta: res.data.meta, message: res.data.message });

/** Human-friendly message from any API error. */
export function getErrorMessage(error, fallback = 'Something went wrong. Please try again.') {
  if (!error) return fallback;
  if (error.code === 'ECONNABORTED') return 'The request timed out. Please try again.';
  if (!error.response) return 'Cannot reach the server. Check that the API is running and you are online.';
  const e = error.response.data?.error;
  if (e?.details?.length && e.code === 'VALIDATION_ERROR') return `${e.message}: ${e.details.map((d) => d.message).join(', ')}`;
  return e?.message || fallback;
}

export const getErrorCode = (error) => error?.response?.data?.error?.code;
export const getErrorDetails = (error) => error?.response?.data?.error?.details;

/** Map server validation details onto react-hook-form fields. */
export function applyServerErrors(error, setError) {
  const details = getErrorDetails(error);
  if (!Array.isArray(details)) return false;
  details.forEach((d) => d.path && setError(d.path, { type: 'server', message: d.message }));
  return details.length > 0;
}

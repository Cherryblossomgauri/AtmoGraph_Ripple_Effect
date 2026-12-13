/**
 * FastAPI returns `detail` as a string for our own errors, but as a list of
 * `{loc, msg}` objects for request validation errors (HTTP 422). String() on
 * that list would show "[object Object]".
 */
export function formatErrorDetail(detail: unknown, fallback: string): string {
  if (typeof detail === 'string') return detail || fallback;
  if (Array.isArray(detail)) {
    const parts = detail
      .map((item) => {
        if (item && typeof item === 'object') {
          const obj = item as { loc?: unknown[]; msg?: unknown };
          const where = Array.isArray(obj.loc) ? obj.loc.filter((x) => x !== 'body').join('.') : '';
          return `${where ? `${where}: ` : ''}${String(obj.msg ?? '')}`.trim();
        }
        return String(item);
      })
      .filter(Boolean);
    return parts.join('; ') || fallback;
  }
  if (detail && typeof detail === 'object') {
    const obj = detail as Record<string, unknown>;
    return String(obj.message ?? obj.msg ?? fallback);
  }
  return fallback;
}

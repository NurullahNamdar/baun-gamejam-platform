const SECRET_KEY = /pass|token|secret|cookie|authorization|csrf|email|phone|student|code|url/i;

/** Parola, belirteç ve kişisel alanlar loga düşmeden önce maskelenir. */
export function redact(value: unknown, key = ''): unknown {
  if (value === null || value === undefined) return value;
  if (SECRET_KEY.test(key)) return '[gizli]';
  if (typeof value === 'string') return value.replace(/[\w.+-]+@[\w-]+\.[\w.-]+/g, '[e-posta]');
  if (Array.isArray(value)) return value.map((v) => redact(v));
  if (typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, redact(v, k)]));
  return value;
}

export function log(level: 'info' | 'warn' | 'error', message: string, fields: Record<string, unknown> = {}): void {
  if (process.env.NODE_ENV === 'test' && level === 'info') return;
  const line = JSON.stringify({ time: new Date().toISOString(), level, message, ...(redact(fields) as object) });
  (level === 'error' ? console.error : console.log)(line);
}

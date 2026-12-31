const tz = 'Europe/Istanbul';
type D = string | Date;
const f = (options: Intl.DateTimeFormatOptions) => { const x = new Intl.DateTimeFormat('tr-TR', { timeZone: tz, ...options }); return (d: D) => x.format(new Date(d)); };

export const date = f({ day: 'numeric', month: 'long', year: 'numeric' });
export const shortDate = f({ day: 'numeric', month: 'short' });
export const dateTime = f({ day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });
export const time = f({ hour: '2-digit', minute: '2-digit' });
export const weekday = f({ weekday: 'long' });
const dayNumber = f({ day: 'numeric' }), dayMonth = f({ day: 'numeric', month: 'long' }), monthKey = f({ month: 'numeric', year: 'numeric' }), yearOf = f({ year: 'numeric' });

export function range(a: D, b: D): string {
  if (date(a) === date(b)) return date(a);
  if (monthKey(a) === monthKey(b)) return `${dayNumber(a)}–${date(b)}`;
  return yearOf(a) === yearOf(b) ? `${dayMonth(a)} – ${date(b)}` : `${date(a)} – ${date(b)}`;
}
export const money = (kurus: number) => `${(kurus / 100).toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} TL`;
export const number = (n: number, digits = 1) => n.toLocaleString('tr-TR', { maximumFractionDigits: digits });
export const fileSize = (bytes: number) => (bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${number(bytes / 1024 / 1024)} MB`);

/** <input type="datetime-local"> her zaman Türkiye saatiyle gösterilir; kullanıcının cihaz saati fark etmez. */
export const toLocalInput = (d: D) => new Intl.DateTimeFormat('sv-SE', { timeZone: tz, dateStyle: 'short', timeStyle: 'short' }).format(new Date(d)).replace(' ', 'T');
export const fromLocalInput = (v: string) => (v ? new Date(`${v}:00+03:00`).toISOString() : '');
export const today = () => new Intl.DateTimeFormat('sv-SE', { timeZone: tz }).format(new Date());

export function ago(d: D): string {
  const minutes = Math.round((Date.now() - new Date(d).getTime()) / 60_000);
  if (minutes < 1) return 'az önce';
  if (minutes < 60) return `${minutes} dk önce`;
  if (minutes < 24 * 60) return `${Math.round(minutes / 60)} sa önce`;
  return minutes < 7 * 24 * 60 ? `${Math.round(minutes / 60 / 24)} gün önce` : shortDate(d);
}
export const initials = (name: string) => name.split(/\s+/).filter(Boolean).map((p) => p[0]).slice(0, 2).join('').toLocaleUpperCase('tr');

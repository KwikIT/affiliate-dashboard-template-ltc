const DAY = 86400000;
export const toISODate = (d: Date) => d.toISOString().slice(0, 10);
export const addDays = (d: Date, n: number) => new Date(d.getTime() + n * DAY);
export const daysBetween = (a: Date, b: Date) => Math.round((b.getTime() - a.getTime()) / DAY);
export const parseISO = (s: string) => new Date(s.length === 10 ? s + "T12:00:00Z" : s);
/** Saturday that starts the Sat–Fri bonus week containing `d` (UTC). */
export function weekStart(d: Date): Date {
  const x = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), 12));
  const dow = x.getUTCDay(); // 0 Sun … 6 Sat
  const back = (dow + 1) % 7;  // Sat → 0, Sun → 1, …, Fri → 6
  return addDays(x, -back);
}
export function utcNoon(y: number, m: number, d: number) { return new Date(Date.UTC(y, m, d, 12)); }
export function monthStart(d: Date) { return utcNoon(d.getUTCFullYear(), d.getUTCMonth(), 1); }
export function monthEnd(d: Date) { return utcNoon(d.getUTCFullYear(), d.getUTCMonth() + 1, 0); }
export function monthLabel(d: Date) { return d.toLocaleDateString("en-US", { month: "long", year: "numeric", timeZone: "UTC" }); }

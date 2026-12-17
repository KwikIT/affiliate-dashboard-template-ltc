/** Formatting helpers — AGENT-RULES §10: currency with symbol and two decimals, dates as `Feb 3, 2026`. */
/** `currency` is an ISO code (e.g. "HKD" → HK$); omitted means US dollars. */
export const money = (n: number, opts: { sign?: boolean; currency?: string } = {}) => {
  const abs = Math.abs(n).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const symbol = currencySymbol(opts.currency);
  if (n < 0) return `−${symbol}${abs}`;
  return (opts.sign && n > 0 ? "+" : "") + `${symbol}${abs}`;
};
const currencySymbol = (currency = "USD") => {
  try {
    return new Intl.NumberFormat("en-US", { style: "currency", currency }).formatToParts(0).find((p) => p.type === "currency")?.value ?? `${currency} `;
  } catch {
    return `${currency} `;
  }
};
export const num = (n: number, digits = 0) => n.toLocaleString("en-US", { minimumFractionDigits: digits, maximumFractionDigits: digits });
/** Volumes (QV / CV) that may not be known yet: "—" instead of 0. */
export const vol = (n: number | null, digits = 0) => (n == null ? "—" : num(n, digits));
export const pct = (n: number, digits = 0) => `${(n * 100).toFixed(digits)}%`;
// A date-only value is noon UTC. A date-time without a zone (ByDesign's "2026-12-13T00:00:00") is read as UTC,
// so it shows the day ByDesign sent: as local time it moved to the previous day east of UTC.
const parse = (iso: string) => new Date(iso.length === 10 ? iso + "T12:00:00Z" : /^\d{4}-\d{2}-\d{2}T[\d:.]+$/.test(iso) ? iso + "Z" : iso);
export const fmtDate = (iso: string | null | undefined) => (iso ? parse(iso).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" }) : "—");
export const fmtDateShort = (iso: string) => parse(iso).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
export const fmtDateLong = (iso: string) => parse(iso).toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric", year: "numeric", timeZone: "UTC" });
export const fmtMDY = (iso: string) => { const d = parse(iso); return `${String(d.getUTCMonth() + 1).padStart(2, "0")}/${String(d.getUTCDate()).padStart(2, "0")}/${d.getUTCFullYear()}`; };
export const fmtDateTime = (iso: string) => parse(iso).toLocaleString("en-US", { month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit", timeZone: "America/Denver" }) + " MT";
export const fmtRange = (startIso: string, endIso: string) => {
  const s = parse(startIso), e = parse(endIso);
  const sameYear = s.getUTCFullYear() === e.getUTCFullYear();
  const sText = s.toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC", ...(sameYear ? {} : { year: "numeric" }) });
  return `${sText} – ${fmtDate(endIso)}`;
};
export const relTime = (iso: string, now = new Date()) => {
  const diff = (now.getTime() - parse(iso).getTime()) / 1000;
  if (diff < 60) return "Just now";
  if (diff < 3600) return `${Math.floor(diff / 60)}m ago`;
  if (diff < 86400) return `${Math.floor(diff / 3600)}h ago`;
  if (diff < 86400 * 2) return "Yesterday";
  if (diff < 86400 * 7) return `${Math.floor(diff / 86400)} days ago`;
  return fmtDate(iso);
};
export const initials = (name: string) => name.trim().split(/\s+/).slice(0, 2).map((w) => w[0]?.toUpperCase() ?? "").join("");
/** Avatar tints — from the designer's dashboard, status-50/700 pairs. */
export const AVATAR_TINTS: [string, string][] = [["#EFF6FF", "#0F60F4"], ["#DCFFF1", "#22A06B"], ["#FFEDD5", "#C2410C"], ["#F3E8FF", "#7E22CE"], ["#F1F4F8", "#4A5567"]];
export const toneFor = (name: string) => { let h = 0; for (let i = 0; i < name.length; i++) h = (h * 31 + name.charCodeAt(i)) % 997; return h % AVATAR_TINTS.length; };
export const cx = (...parts: (string | false | null | undefined)[]) => parts.filter(Boolean).join(" ");

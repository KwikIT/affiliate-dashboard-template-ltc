// EBO settings. The enrollment base URL can be set by an admin (stored by the app, e.g. in a settings
// table) and falls back to ENROLLMENT_BASE_URL. eboConfig returns null when neither is set, so callers
// can report "not configured" instead of crashing. CI builds with no env vars.

import { marketUrls } from "@kwikit/obo";

type Env = Record<string, string | undefined>;

// What the link carries.
//   "store": the store theme's EBO contract (sponsor, customer prefill, NetFi identity params). AVA.
//   "enroll-app": a standalone enrollment app that only takes the market and the sponsor:
//                 ?market=<ISO2>&repId=<sponsor>. The app collects the customer's details itself.
export type EnrollLinkStyle = "store" | "enroll-app";

export interface EboConfig {
  // The enrollment page. May hold "{market}" (the customer's market, lower-case ISO code).
  enrollBaseUrl: string;
  // How enrollBaseUrl's link is built (ENROLLMENT_LINK_STYLE, default "store").
  linkStyle?: EnrollLinkStyle;
  // Per-market store enrollment pages (ENROLLMENT_BASE_URL_<CC>), keyed by upper-case ISO code. Win over
  // enrollBaseUrl and always use the "store" contract: a market gets one when its enrollment moves to its store.
  enrollUrlsByMarket?: Readonly<Record<string, string>>;
}

export interface EnrollTarget {
  url: string;
  style: EnrollLinkStyle;
}

// The admin-set URL if present, else ENROLLMENT_BASE_URL, else null. Throws on a URL that isn't absolute
// http(s), so a typo fails loudly instead of sending reps to a broken page.
export function enrollmentBaseUrl(adminEnrollBaseUrl: string | null | undefined, env: Env = process.env): string | null {
  const admin = adminEnrollBaseUrl?.trim();
  const value = admin || env.ENROLLMENT_BASE_URL?.trim();
  if (!value) return null;
  if (!/^https?:\/\//.test(value)) {
    throw new Error(`${admin ? "enrollBaseUrl (admin setting)" : "ENROLLMENT_BASE_URL"} must be an absolute http(s) URL`);
  }
  return value;
}

export function eboConfig(env: Env = process.env, { enrollBaseUrl }: { enrollBaseUrl?: string | null } = {}): EboConfig | null {
  const url = enrollmentBaseUrl(enrollBaseUrl, env);
  if (!url) return null;
  return { enrollBaseUrl: url, linkStyle: linkStyle(env.ENROLLMENT_LINK_STYLE), enrollUrlsByMarket: marketUrls(env, "ENROLLMENT_BASE_URL_") };
}

// Where a customer in this market enrolls: the market's own store page if set, else the base URL (with
// {market} filled in). Null when the URL needs a market and the code isn't a two-letter one.
export function enrollTargetFor(config: EboConfig, market: string | null | undefined): EnrollTarget | null {
  const code = market?.trim().toUpperCase() ?? "";
  const valid = /^[A-Z]{2}$/.test(code);
  const own = valid ? config.enrollUrlsByMarket?.[code] : undefined;
  if (own) return { url: own, style: "store" };
  const style = config.linkStyle ?? "store";
  if (!config.enrollBaseUrl.includes("{market}")) return { url: config.enrollBaseUrl, style };
  return valid ? { url: config.enrollBaseUrl.replaceAll("{market}", code.toLowerCase()), style } : null;
}

function linkStyle(raw: string | undefined): EnrollLinkStyle {
  const value = raw?.trim().toLowerCase();
  if (!value || value === "store") return "store";
  if (value === "enroll-app") return "enroll-app";
  throw new Error(`ENROLLMENT_LINK_STYLE must be "store" or "enroll-app", got "${raw}"`);
}

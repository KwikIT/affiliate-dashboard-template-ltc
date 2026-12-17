// "Enroll a customer for my team", on submit: the framework-free body of AVA's POST /api/obo/enroll-link.
//
// The app's route builds the scope from the session (scopeFromSession), passes the form body and maps
// the status to HTTP: invalid → 400, not_in_downline / no_sponsor → 403, email_has_account → 409,
// not_configured → 503, ok → 200 { url }, thrown → 502.
//
// Session-as-self: the acting rep stays signed in as themself the whole time. Nothing here reads or
// writes a session or cookie, and the sponsor never becomes the acting rep: it only travels in the link.

import { log } from "@kwikit/bff-core";
import type { RepScope } from "@kwikit/rep-scope";
import { authorizeEbo, type EboRefusal, type SponsorStatusCheck } from "./authorize";
import { enrollTargetFor, type EboConfig } from "./config";
import { validateCustomer, type CustomerFieldError } from "./customer";
import { formatterFor, type FormatterRegistry } from "./formatters";
import { buildEnrollLink } from "./links";

export interface EnrollDeps {
  // The request's scope (scopeFromSession). Its self is the acting rep.
  scope: RepScope;
  config: EboConfig | null;
  // The acting rep's wallet uuid, if the session carries one (sent as obo_wallet_id).
  actingWalletUuid?: string | null;
  formatters?: FormatterRegistry;
  // Brand hook: true when the email already has an account (AVA checked this; one person must not hold
  // both a customer and a distributor account). The UI then says "log in instead". Optional. Gets the
  // customer's market. Must throw when the lookup is down; the route answers 502.
  emailHasAccount?: (email: string, market: string) => Promise<boolean>;
  // Brand rule: sponsors whose rep status is blocked can't enroll anyone. Optional.
  sponsorStatus?: SponsorStatusCheck | null;
}

export interface EnrollRequest {
  // Untrusted: checked against the acting rep's downline.
  sponsorRepDid?: unknown;
  customer?: unknown;
}

export type EnrollResult =
  | { status: "not_configured" }
  | { status: "no_enrollment_for_market"; market: string }
  | { status: "invalid"; errors: Record<string, CustomerFieldError> }
  | { status: EboRefusal }
  | { status: "email_has_account" }
  | { status: "ok"; url: string; sponsorRepDid: string };

export async function enrollOnBehalf(deps: EnrollDeps, request: EnrollRequest): Promise<EnrollResult> {
  if (!deps.config) return { status: "not_configured" };

  const form = validateCustomer(request.customer);
  if (!form.ok) return { status: "invalid", errors: form.errors };
  const { customer } = form;
  const formatter = formatterFor(deps.formatters, customer.address.country);
  const errors: Record<string, CustomerFieldError> = { ...(formatter.validate?.(customer.address) ?? {}) };
  if (customer.phone && !formatter.normalizePhone(customer.phone)) errors.phone = "invalid";
  if (Object.keys(errors).length) return { status: "invalid", errors };

  // The sponsor is checked again here, whatever the picker showed.
  const auth = await authorizeEbo(deps.scope, typeof request.sponsorRepDid === "string" ? request.sponsorRepDid : null, deps.sponsorStatus);
  if (!auth.ok) return { status: auth.reason };

  const market = customer.address.country;
  const target = enrollTargetFor(deps.config, market);
  if (!target) return { status: "no_enrollment_for_market", market };

  if (deps.emailHasAccount && (await deps.emailHasAccount(customer.email, market))) return { status: "email_has_account" };

  const url = buildEnrollLink({
    enrollBaseUrl: target.url,
    style: target.style,
    actingRep: { repDid: deps.scope.self, walletUuid: deps.actingWalletUuid ?? null },
    sponsor: auth.sponsor,
    customer,
    formatters: deps.formatters,
  });
  // No PII and no URL in the log: only who enrolled under whom, and the market.
  log("info", "ebo.link_built", { repDid: deps.scope.self, sponsorRepDid: auth.sponsor.sponsorRepDid, country: customer.address.country });
  return { status: "ok", url, sponsorRepDid: auth.sponsor.sponsorRepDid };
}

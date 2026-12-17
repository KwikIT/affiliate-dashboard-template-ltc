// What the app's routes call: one wallet service per server instance, built from the brand's gateway,
// balance source and linkage. It decides nothing brand-specific; it logs safely and turns failures
// into outcomes a route can map to a page or a status.
//
// Scope: the wallet is "own" data (rep-scope's `own` access). Every method takes the signed-in rep's
// identity from the session. There's deliberately no "open someone else's wallet" method.

import { BffError, log, type ErrorCode } from "@kwikit/bff-core";
import { unavailableBalanceSource } from "./balance";
import { redactSsoUrl } from "./normalize";
import type { BalanceSource, WalletBalance, WalletGateway, WalletIdentity, WalletLinkage } from "./types";

export interface WalletServiceDeps {
  // Null when the brand hasn't configured one: SSO answers not_configured.
  gateway: WalletGateway | null;
  balance?: BalanceSource;
  linkage?: WalletLinkage | null;
  now?: () => number;
}

export type SsoOutcome =
  | { outcome: "redirect"; url: string }
  | { outcome: "no_wallet" }
  | { outcome: "not_configured" }
  | { outcome: "error"; code: ErrorCode };

export interface WalletStatus {
  // The Wallet button can be shown.
  sso: boolean;
  // A live balance source is wired (false for the placeholder).
  balance: boolean;
  // Which linkage directions exist.
  walletForRep: boolean;
  repDidForWallet: boolean;
}

export function createWalletService(deps: WalletServiceDeps) {
  const now = deps.now ?? Date.now;
  const balanceSource = deps.balance ?? unavailableBalanceSource;
  const linkage = deps.linkage ?? null;

  // The signed-in rep's single-use sign-in link. Never throws: errors come back as an outcome with
  // a code. The log line has the outcome, timing and the redacted link only, never the link or the email.
  async function sso(identity: WalletIdentity): Promise<SsoOutcome> {
    const repDid = identity.repDid?.trim();
    if (!repDid) throw new BffError("BAD_REQUEST", { detail: "wallet sso needs the session RepDID" });
    const gateway = deps.gateway;
    if (!gateway) {
      log("warn", "wallet.sso", { repDid, outcome: "not_configured" });
      return { outcome: "not_configured" };
    }
    const started = now();
    try {
      const url = await gateway.ssoUrl({ repDid, email: identity.email?.trim() || null });
      if (!url) {
        log("warn", "wallet.sso", { repDid, gateway: gateway.name, outcome: "no_wallet", durationMs: now() - started });
        return { outcome: "no_wallet" };
      }
      log("info", "wallet.sso", { repDid, gateway: gateway.name, outcome: "redirect", target: redactSsoUrl(url), durationMs: now() - started });
      return { outcome: "redirect", url };
    } catch (err) {
      const code: ErrorCode = err instanceof BffError ? err.code : "INTERNAL";
      log("error", "wallet.sso", { repDid, gateway: gateway.name, outcome: "error", code, durationMs: now() - started });
      return { outcome: "error", code };
    }
  }

  // The signed-in rep's balance. Throws BffError when a live source fails (show "try again", never 0).
  async function balance(identity: WalletIdentity): Promise<WalletBalance> {
    const repDid = identity.repDid?.trim();
    if (!repDid) throw new BffError("BAD_REQUEST", { detail: "wallet balance needs the session RepDID" });
    return balanceSource.getBalance({ repDid, email: identity.email?.trim() || null });
  }

  // Wallet uuid → RepDID, for degraded SSO recovery and attribution (e.g. an OBO order stamped with a
  // wallet uuid). Null when there's no linkage for that direction or no single rep. The caller must
  // still check the RepDID is in scope (rep-scope assertInScope) before showing or acting on it.
  async function repDidForWallet(walletUuid: string): Promise<string | null> {
    if (!linkage?.repDidForWallet || !walletUuid.trim()) return null;
    return linkage.repDidForWallet(walletUuid.trim());
  }

  // RepDID → wallet uuid. Same rules: null when unsupported, caller checks scope first.
  async function walletForRep(repDid: string): Promise<string | null> {
    if (!linkage?.walletForRep || !repDid.trim()) return null;
    return linkage.walletForRep(repDid.trim());
  }

  // For GET /api/wallet/status: what the UI may show. Config only, no upstream call.
  function status(): WalletStatus {
    return {
      sso: deps.gateway !== null,
      balance: balanceSource.live,
      walletForRep: Boolean(linkage?.walletForRep),
      repDidForWallet: Boolean(linkage?.repDidForWallet),
    };
  }

  return { sso, balance, repDidForWallet, walletForRep, status };
}

export type WalletService = ReturnType<typeof createWalletService>;

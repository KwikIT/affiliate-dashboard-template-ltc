// Checks a wallet ↔ rep link against the system of record before anyone acts on it.
//
// The wallet side (e.g. GET …/rep/{uuid}) says which rep owns a wallet. The rep's own record may say
// which wallet the rep has (a wallet uuid field) and their email. The link is trusted only when they agree:
//   1. the record has a wallet uuid → it must equal the wallet's uuid;
//   2. else, both emails known → they must be equal (ignoring case);
//   3. else nothing to compare → kept, logged as unverified (or dropped with requireVerified).
// Any disagreement: null (show no wallet data, attribute nothing) and a wallet.link_mismatch log line.
// Never logs an email.

import { log } from "@kwikit/bff-core";
import type { WalletLinkage } from "./types";

export interface RepRecord {
  // The wallet uuid the rep's record holds, if any.
  walletUuid?: string | null;
  email?: string | null;
}

export interface LinkageCheck {
  // The rep's record, or null when the rep is unknown (a mismatch). Throws when the source is down.
  repRecord(repDid: string): Promise<RepRecord | null>;
  // The wallet owner's email, from the wallet side, when it can say. Optional.
  walletEmail?(walletUuid: string): Promise<string | null>;
  // Drop links nothing could confirm. Default false: kept, logged as wallet.link_unverified.
  requireVerified?: boolean;
}

export type LinkVerdict = "match" | "mismatch" | "unverified";

export async function checkLink(check: LinkageCheck, repDid: string, walletUuid: string): Promise<LinkVerdict> {
  const record = await check.repRecord(repDid);
  if (!record) return "mismatch";
  const recordUuid = clean(record.walletUuid);
  if (recordUuid) return recordUuid.toLowerCase() === walletUuid.trim().toLowerCase() ? "match" : "mismatch";
  const recordEmail = clean(record.email);
  const walletEmail = recordEmail && check.walletEmail ? clean(await check.walletEmail(walletUuid)) : null;
  if (recordEmail && walletEmail) return recordEmail.toLowerCase() === walletEmail.toLowerCase() ? "match" : "mismatch";
  return "unverified";
}

// The same linkage, with every answer checked. Directions the inner linkage lacks stay absent.
export function verifiedLinkage(inner: WalletLinkage, check: LinkageCheck): WalletLinkage {
  async function verdict(direction: string, repDid: string, walletUuid: string): Promise<boolean> {
    const result = await checkLink(check, repDid, walletUuid);
    if (result === "match") return true;
    if (result === "mismatch") {
      log("warn", "wallet.link_mismatch", { linkage: inner.name, direction, repDid, walletUuid });
      return false;
    }
    log(check.requireVerified ? "warn" : "info", "wallet.link_unverified", { linkage: inner.name, direction, repDid, walletUuid, kept: !check.requireVerified });
    return !check.requireVerified;
  }

  return {
    name: `${inner.name}+verified`,
    ...(inner.repDidForWallet
      ? {
          async repDidForWallet(walletUuid: string) {
            const repDid = await inner.repDidForWallet!(walletUuid);
            return repDid && (await verdict("wallet_to_rep", repDid, walletUuid)) ? repDid : null;
          },
        }
      : {}),
    ...(inner.walletForRep
      ? {
          async walletForRep(repDid: string) {
            const walletUuid = await inner.walletForRep!(repDid);
            return walletUuid && (await verdict("rep_to_wallet", repDid, walletUuid)) ? walletUuid : null;
          },
        }
      : {}),
  };
}

function clean(value: string | null | undefined): string | null {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

// "Order for another rep", after the rep picks someone: one store link per saved address.
//
// The framework-free body of AVA's GET /api/obo/recipients/:repDid. The app's route reads the
// session, calls this and maps the status to HTTP (forbidden → 403, a thrown error → 502).
// Every refusal (no payer, self, outside the downline, unknown or junk RepDID) is the same "forbidden",
// so the response never reveals whether a rep exists. The reason is only in the obo.refused log line.

import { log } from "@kwikit/bff-core";
import type { DownlineMember } from "@kwikit/bydesign-client/genealogy";
import { authorizeObo, type DownlineLookup } from "./authorize";
import { storeUrlFor, type OboConfig } from "./config";
import { e164Phone, fullName, identityParams, orderParams, storeUrl, type Payer, type PhoneNormalizer, type Recipient, type StoreAddress } from "./links";

// What the brand knows about the recipient beyond ByDesign: their Shopify customer, wallet and
// saved addresses. Every field is optional; whatever is missing is left out of the link.
export interface RecipientProfile extends Recipient {
  email?: string | null;
  addresses?: StoreAddress[];
}

export interface RecipientDeps {
  downline: DownlineLookup;
  config: Pick<OboConfig, "storeBaseUrl" | "treeRule"> & Partial<Pick<OboConfig, "storeUrlsByMarket">> | null;
  // Rep statuses that can't be ordered for (see authorizeObo). Absent: statuses aren't checked.
  blockedStatuses?: readonly string[];
  // The recipient's market (ISO alpha-2), when the store URL depends on it and an address has no country.
  marketOf?: (member: DownlineMember) => string | null;
  // Brand hook (Shopify customer, wallet). Best effort: an error or null only leaves params out.
  lookupRecipient?: (member: DownlineMember) => Promise<RecipientProfile | null>;
  // The recipient's profile link on the dashboard, sent as recipient_profile_url.
  profileUrl?: string | null;
  normalizePhone?: PhoneNormalizer;
}

export interface RecipientOption {
  address: StoreAddress | null;
  url: string;
}

export type RecipientResult =
  | { status: "forbidden" }
  | {
      status: "ok";
      repDid: string;
      name: string;
      eligible: boolean;
      reason: string | null;
      hasWallet: boolean;
      hasShopifyCustomer: boolean;
      options: RecipientOption[];
    };

export async function recipientOptions(deps: RecipientDeps, payer: Payer, targetRepDid: string | null | undefined): Promise<RecipientResult> {
  if (!payer.repDid?.trim()) return { status: "forbidden" };
  const auth = await authorizeObo(deps.downline, payer.repDid, targetRepDid, { treeRule: deps.config?.treeRule, blockedStatuses: deps.blockedStatuses });
  if (!auth.ok) return { status: "forbidden" };
  const { member } = auth;

  let profile: RecipientProfile | null = null;
  if (deps.lookupRecipient) {
    try {
      profile = await deps.lookupRecipient(member);
    } catch (err) {
      log("warn", "obo.recipient_lookup_failed", { repDid: member.repDid, cause: err instanceof Error ? err.name : "unknown" });
    }
  }

  const recipient: Recipient = {
    customerId: profile?.customerId ?? null,
    firstName: profile?.firstName ?? member.firstName,
    lastName: profile?.lastName ?? member.lastName,
    phone: profile?.phone ?? null,
    walletUuid: profile?.walletUuid ?? null,
  };
  const base = {
    status: "ok" as const,
    repDid: member.repDid,
    name: fullName(recipient.firstName, recipient.lastName) || fullName(member.firstName, member.lastName),
    hasWallet: Boolean(recipient.walletUuid),
    hasShopifyCustomer: Boolean(profile?.customerId),
  };
  if (!deps.config) return { ...base, eligible: false, reason: "The Order on Behalf store URL is not configured.", options: [] };

  const config = { storeUrlsByMarket: {}, ...deps.config };
  const identity = identityParams(payer, member.repDid);
  const addresses: (StoreAddress | null)[] = profile?.addresses?.length ? profile.addresses : [null];
  const memberMarket = deps.marketOf?.(member) ?? null;
  // One store per market: each address goes to its own country's store, else the recipient's market's.
  const options = addresses.flatMap((address) => {
    const storeBase = storeUrlFor(config, address?.countryCode || memberMarket);
    if (!storeBase) return [];
    return [{ address, url: storeUrl(storeBase, { ...identity, ...orderParams({ recipient, address, profileUrl: deps.profileUrl ?? null }, deps.normalizePhone ?? e164Phone) }) }];
  });
  if (!options.length) {
    log("warn", "obo.no_store_for_market", { repDid: member.repDid, market: memberMarket });
    return { ...base, eligible: false, reason: "There is no store for this rep's market.", options: [] };
  }
  return { ...base, eligible: true, reason: null, options };
}

// Gateway and linkage on NetFi's issuer API (@kwikit/netfi-wallet), for brands that call NetFi directly.
// This file only adapts that client to the wallet contracts: signing, lookups and SSO minting stay
// in @kwikit/netfi-wallet.

import type { NetFiWalletClient } from "@kwikit/netfi-wallet";
import type { WalletGateway, WalletIdentity, WalletLinkage } from "../types";

type SsoClient = Pick<NetFiWalletClient, "walletSsoUrl">;
type LookupClient = Pick<NetFiWalletClient, "walletUuidForRep">;

// SSO: the rep's wallet by RepDID, else by exact session email, then a single-use login link.
export function netFiGateway(client: SsoClient): WalletGateway {
  return {
    name: "netfi",
    ssoUrl: (identity: WalletIdentity) => client.walletSsoUrl({ repDid: identity.repDid, email: identity.email ?? null }),
  };
}

// RepDID → wallet only. NetFi's issuer API has no lookup by wallet uuid, so wallet → RepDID needs
// another linkage (see the skill's client questions).
export function netFiLinkage(client: LookupClient): WalletLinkage {
  return {
    name: "netfi",
    walletForRep: (repDid: string) => client.walletUuidForRep(repDid),
  };
}

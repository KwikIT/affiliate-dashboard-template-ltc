// The wallet clients the app uses, one per server instance so their caches and tokens are shared.
// - netFiWallet(): the NetFi issuer API client (OBO recipient wallets, and wallet SSO by default).
// - walletService(): the Wallet entry point (@kwikit/wallet): SSO, status, balance, linkage. Its
//   gateway is the WALLET_GATEWAY_* HTTP gateway (ORDS, as on AVA) when configured, else NetFi.
//   No balance (Rron, Q6): no live balance source exists; reps see it in the NetFi portal after SSO.
//   balance answers "not available". When NetFi exposes one, show Available and Product Credits.
//   Linkage (Q5): uuid → RepDID from ORDS GET …/uwallet/rep/{uuid} (WALLET_GATEWAY_REP_PATH), then
//   checked against ByDesign: BD01 DistributorUUID first, else the email. A mismatch shows no wallet data
//   and logs wallet.link_mismatch.

import { BffError } from "@kwikit/bff-core";
import { createNetFiWalletClient, netFiWalletConfig, type NetFiWalletClient } from "@kwikit/netfi-wallet";
import { createHttpWalletGateway, createWalletService, httpWalletGatewayConfig, netFiGateway, netFiLinkage, verifiedLinkage, type LinkageCheck, type WalletService } from "@kwikit/wallet";
import { byDesignClient } from "./bydesign/client";
import { repFacts } from "./bydesign/repFacts";

let shared: NetFiWalletClient | null | undefined;
let service: WalletService | undefined;

// Null when the NETFI_WALLET_* vars are unset. A malformed key or URL throws BffError NOT_CONFIGURED.
export function netFiWallet(): NetFiWalletClient | null {
  if (shared !== undefined) return shared;
  const config = readConfig("netfi-wallet", netFiWalletConfig);
  shared = config ? createNetFiWalletClient(config) : null;
  return shared;
}

// Always a service; with nothing configured, sso() answers not_configured and status() is all false.
// A malformed WALLET_GATEWAY_* or NETFI_WALLET_* value throws BffError NOT_CONFIGURED.
export function walletService(): WalletService {
  if (service) return service;
  const httpConfig = readConfig("wallet-gateway", httpWalletGatewayConfig);
  const viaGateway = httpConfig ? createHttpWalletGateway(httpConfig) : null;
  const netfi = viaGateway ? null : netFiWallet();
  const linkage = viaGateway ?? (netfi ? netFiLinkage(netfi) : null);
  service = createWalletService({
    gateway: viaGateway ?? (netfi ? netFiGateway(netfi) : null),
    linkage: linkage ? verifiedLinkage(linkage, byDesignLinkageCheck) : null,
  });
  return service;
}

// The rep's own record in ByDesign (BD01): DistributorUUID and email. No wallet-side email source yet, so
// a rep without DistributorUUID is kept as unverified (logged) until OQ-49 confirms the field is filled.
export const byDesignLinkageCheck: LinkageCheck = {
  repRecord: async (repDid) => {
    const facts = await repFacts(byDesignClient(), repDid);
    return facts && { walletUuid: facts.walletUuid, email: facts.email };
  },
};

function readConfig<T>(upstream: string, read: () => T): T {
  try {
    return read();
  } catch (err) {
    throw new BffError("NOT_CONFIGURED", { upstream, detail: err instanceof Error ? err.message : "invalid wallet config" });
  }
}

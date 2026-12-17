export type { AvailableBalance, BalanceSource, BalanceUnavailableReason, WalletBalance, WalletCredit, WalletGateway, WalletIdentity, WalletLinkage } from "./types";
export { extractRepDid, extractSsoUrl, redactSsoUrl, type ExtractSsoUrlOptions } from "./normalize";
export { unavailableBalanceSource, walletBalance } from "./balance";
export { createWalletService, type SsoOutcome, type WalletService, type WalletServiceDeps, type WalletStatus } from "./service";
export { netFiGateway, netFiLinkage } from "./gateways/netfi";
export {
  WALLET_GATEWAY_UPSTREAM,
  createHttpWalletGateway,
  httpWalletGatewayConfig,
  type HttpWalletGatewayConfig,
  type HttpWalletGatewayOptions,
} from "./gateways/http";
export { checkLink, verifiedLinkage, type LinkageCheck, type LinkVerdict, type RepRecord } from "./verify";

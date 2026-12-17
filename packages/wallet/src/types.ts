// The contracts the app wires together. Everything brand-specific (which gateway, where the balance
// comes from, how a wallet maps back to a RepDID) is an implementation of one of these, chosen in the app.

// Who is opening the wallet. Always from the verified session (rep-scope's resolveRepDid), never from
// the request: the gateway signs whoever this is in to their wallet.
export interface WalletIdentity {
  repDid: string;
  email?: string | null;
}

// Mints wallet sign-in links. One per brand: NetFi's issuer API, an OAuth HTTP gateway, or the brand's own.
export interface WalletGateway {
  // Short name for logs, e.g. "netfi" or "http".
  readonly name: string;
  // A fresh single-use sign-in link for this rep's wallet, or null when they have no wallet.
  // Throws BffError when the gateway can't answer. The link is a credential: never cache or log it.
  ssoUrl(identity: WalletIdentity): Promise<string | null>;
}

// Rep ↔ wallet linkage. Both directions are optional: a brand implements what its upstream offers.
// Null means "no single wallet / rep for this id"; a throw means the upstream couldn't answer.
export interface WalletLinkage {
  readonly name: string;
  walletForRep?(repDid: string): Promise<string | null>;
  repDidForWallet?(walletUuid: string): Promise<string | null>;
}

export interface WalletCredit {
  // Brand's own key, e.g. "product_credit". The package never interprets it.
  kind: string;
  label: string;
  amount: string;
}

// Amounts are decimal strings exactly as the source gave them: never floats, never recalculated.
export interface AvailableBalance {
  available: true;
  // ISO 4217, upper case.
  currency: string;
  amount: string;
  // When the source computed it (ISO 8601), if it says.
  asOf: string | null;
  // Product / qualifying credits, when the brand has them.
  credits: WalletCredit[];
}

export type WalletBalance = AvailableBalance | { available: false; reason: BalanceUnavailableReason };

export type BalanceUnavailableReason = "not_configured" | "no_wallet" | "unsupported";

// Where a rep's balance comes from. Throws BffError when the source fails, so the UI shows "try
// again" and never a zero balance.
export interface BalanceSource {
  readonly name: string;
  // False for the placeholder source: the UI hides the balance instead of showing "not available".
  readonly live: boolean;
  getBalance(identity: WalletIdentity): Promise<WalletBalance>;
}

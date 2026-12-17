// Balance sources. No brand has a live wallet balance yet, so the default answers "not available"
// and the UI can be built against the real shape now. A live source implements BalanceSource.

import type { AvailableBalance, BalanceSource, WalletCredit } from "./types";

// The placeholder: always { available: false, reason: "not_configured" }. live is false so the UI can
// hide the balance tile instead of showing an empty one.
export const unavailableBalanceSource: BalanceSource = {
  name: "none",
  live: false,
  getBalance: async () => ({ available: false, reason: "not_configured" }),
};

// Builds an available balance, refusing anything that isn't a plain decimal string, so a float or a
// formatted value ("$1,200") from a source is caught here and not shown as money.
export function walletBalance(input: { currency: string; amount: string | number; asOf?: string | null; credits?: WalletCredit[] }): AvailableBalance {
  const amount = decimal(input.amount, "amount");
  const currency = input.currency.trim().toUpperCase();
  if (!/^[A-Z]{3}$/.test(currency)) throw new Error(`balance currency must be an ISO 4217 code, got "${input.currency}"`);
  const credits = (input.credits ?? []).map((c) => ({ kind: c.kind, label: c.label, amount: decimal(c.amount, `credit ${c.kind}`) }));
  return { available: true, currency, amount, asOf: input.asOf ?? null, credits };
}

function decimal(value: string | number, what: string): string {
  // Numbers are accepted only when they're integers: those survive JSON exactly.
  const text = typeof value === "number" ? (Number.isSafeInteger(value) ? String(value) : "") : value.trim();
  if (!/^-?\d+(\.\d+)?$/.test(text)) throw new Error(`balance ${what} must be a decimal string`);
  return text;
}

// NetFi wallet (uWallet) issuer settings, read from env vars.
//
// Returns null when the wallet isn't configured, so callers can report "not configured" instead of
// crashing. A private key that isn't a valid PEM throws: that's a deploy mistake, not "off".

import { createPrivateKey, type KeyObject } from "node:crypto";
import { requireHttps } from "@kwikit/bff-core";

type Env = Record<string, string | undefined>;

export interface NetFiWalletConfig {
  // The issuer API host (Postman: BaseUrl_AutoDebit), without a trailing slash.
  baseUrl: string;
  // The client portal (Postman: BaseUrl_ClientPortal): mints login tokens and hosts the ssologin page.
  // Defaults to baseUrl, which is how AVA ran it (one UWALLET_CLIENT_PORTAL_URL for both).
  portalUrl: string;
  // The JWT `sub`: the API code NetFi pairs with the private key (Postman: Issuer_ApiCode).
  issuerApiCode: string;
  privateKey: KeyObject;
}

export function netFiWalletConfig(env: Env = process.env): NetFiWalletConfig | null {
  const baseUrl = env.NETFI_WALLET_API_URL?.trim();
  const issuerApiCode = env.NETFI_WALLET_ISSUER_API_CODE?.trim();
  const rawKey = env.NETFI_WALLET_ISSUER_PRIVATE_KEY?.trim();
  if (!baseUrl || !issuerApiCode || !rawKey) return null;

  let privateKey: KeyObject;
  try {
    privateKey = createPrivateKey(normalizePem(rawKey));
  } catch {
    // The parser's message can quote key material; never pass it on.
    throw new Error("NETFI_WALLET_ISSUER_PRIVATE_KEY is not a valid PEM private key");
  }
  if (privateKey.asymmetricKeyType !== "rsa") throw new Error("NETFI_WALLET_ISSUER_PRIVATE_KEY must be an RSA key (RS512)");

  const apiUrl = requireHttps("NetFi wallet API URL", baseUrl.replace(/\/+$/, ""));
  const portal = env.NETFI_WALLET_PORTAL_URL?.trim();
  return {
    baseUrl: apiUrl,
    portalUrl: portal ? requireHttps("NetFi wallet portal URL", portal.replace(/\/+$/, "")) : apiUrl,
    issuerApiCode,
    privateKey,
  };
}

// Re-wraps a PEM whose line breaks were lost in a single-line secret: literal "\n" escapes, or
// newlines flattened to spaces (both seen in AVA's deploys).
export function normalizePem(raw: string): string {
  const pem = raw.replace(/\\n/g, "\n");
  const match = pem.match(/-----BEGIN ([A-Z ]+)-----([\s\S]*?)-----END \1-----/);
  if (!match) return pem;
  const [, label, body] = match;
  const lines = body.replace(/\s+/g, "").match(/.{1,64}/g) ?? [];
  return `-----BEGIN ${label}-----\n${lines.join("\n")}\n-----END ${label}-----\n`;
}

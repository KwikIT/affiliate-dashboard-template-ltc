// The "Issuer Authenticated" JWT NetFi expects on its admin endpoints:
//   header { alg: RS512, typ: JWT }, payload { sub: <issuer api code>, iss: "moola-buisness", iat, exp }
// sent as `Authorization: Token <jwt>`. NetFi rejects lifetimes over an hour.

import { sign } from "node:crypto";
import type { NetFiWalletConfig } from "./config";

// NetFi's issuer string; the spelling is theirs.
export const ISSUER_ISS = "moola-buisness";
// Postman uses 3000 s; NetFi's maximum is 3600 s.
export const ISSUER_TOKEN_TTL_S = 3000;

export function signIssuerToken(config: Pick<NetFiWalletConfig, "issuerApiCode" | "privateKey">, now = Math.floor(Date.now() / 1000)): string {
  const header = base64url(JSON.stringify({ alg: "RS512", typ: "JWT" }));
  const payload = base64url(JSON.stringify({ sub: config.issuerApiCode, iss: ISSUER_ISS, iat: now, exp: now + ISSUER_TOKEN_TTL_S }));
  // RS512 = RSASSA-PKCS1-v1_5 with SHA-512, which is what sign() does with an RSA key.
  const signature = sign("sha512", Buffer.from(`${header}.${payload}`), config.privateKey).toString("base64url");
  return `${header}.${payload}.${signature}`;
}

function base64url(text: string): string {
  return Buffer.from(text, "utf8").toString("base64url");
}

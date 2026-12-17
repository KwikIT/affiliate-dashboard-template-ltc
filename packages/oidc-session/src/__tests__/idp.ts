import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { exportJWK, generateKeyPair, SignJWT, type JWTPayload } from "jose";
import type { OidcConfig } from "../config";

// A real local IdP: discovery, JWKS and token endpoints on 127.0.0.1, signing with a fresh RSA key.
// Tests exercise actual fetch and jose JWKS retrieval instead of mocks.

export interface TestIdp {
  url: string;
  issuer: string;
  config: OidcConfig;
  // Signs an ID token. Defaults: this issuer, aud = client id, exp in 5 minutes. Pass undefined to omit one.
  sign: (claims: JWTPayload, opts?: { iss?: string; aud?: string | string[]; expSecondsFromNow?: number }) => Promise<string>;
  // What the token endpoint answers next.
  respondWith: (status: number, body: unknown) => void;
  tokenRequests: URLSearchParams[];
  close: () => Promise<void>;
}

export const CLIENT_ID = "backoffice-test";

export async function startIdp(opts: { endSession?: boolean } = {}): Promise<TestIdp> {
  const { publicKey, privateKey } = await generateKeyPair("RS256");
  const jwk = { ...(await exportJWK(publicKey)), kid: "k1", alg: "RS256", use: "sig" };
  const tokenRequests: URLSearchParams[] = [];
  let token = { status: 500, body: {} as unknown };

  const server = createServer(async (req, res) => {
    const path = new URL(req.url ?? "/", "http://x").pathname;
    if (path === "/.well-known/openid-configuration") {
      return json(res, 200, {
        issuer: url,
        authorization_endpoint: `${url}/auth`,
        token_endpoint: `${url}/token`,
        jwks_uri: `${url}/jwks`,
        ...(opts.endSession === false ? {} : { end_session_endpoint: `${url}/session/end` }),
      });
    }
    if (path === "/jwks") return json(res, 200, { keys: [jwk] });
    if (path === "/token" && req.method === "POST") {
      tokenRequests.push(new URLSearchParams(await readBody(req)));
      return json(res, token.status, token.body);
    }
    json(res, 404, {});
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;

  return {
    url,
    issuer: url,
    config: {
      discoveryUrl: `${url}/.well-known/openid-configuration`,
      clientId: CLIENT_ID,
      clientSecret: "client-secret",
      redirectUri: "https://backoffice.example/api/auth/callback",
      postLogoutRedirectUri: "https://backoffice.example/login?signedout=1",
      extraAudiences: [],
      repDidClaim: "external_id",
      scopes: "openid profile email",
    },
    sign: async (claims, o = {}) => {
      const jwt = new SignJWT(claims).setProtectedHeader({ alg: "RS256", kid: "k1" }).setIssuedAt();
      const iss = "iss" in o ? o.iss : url;
      const aud = "aud" in o ? o.aud : CLIENT_ID;
      if (iss) jwt.setIssuer(iss);
      if (aud) jwt.setAudience(aud);
      jwt.setExpirationTime(Math.floor(Date.now() / 1000) + (o.expSecondsFromNow ?? 300));
      return jwt.sign(privateKey);
    },
    respondWith: (status, body) => { token = { status, body }; },
    tokenRequests,
    close: () => new Promise((resolve) => { server.closeAllConnections(); server.close(() => resolve()); }),
  };
}

function json(res: ServerResponse, status: number, body: unknown) {
  res.writeHead(status, { "content-type": "application/json; charset=utf-8" });
  res.end(JSON.stringify(body));
}

function readBody(req: IncomingMessage): Promise<string> {
  return new Promise((resolve) => {
    let data = "";
    req.on("data", (chunk) => { data += chunk; });
    req.on("end", () => resolve(data));
  });
}

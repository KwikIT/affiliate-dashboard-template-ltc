import { Redis } from "ioredis";
import { log } from "@kwikit/bff-core";
import { memoryRevocations, redisRevocations, sessionSecret, sessionSettings, type RevocationStore, type SessionSettings } from "@kwikit/oidc-session";
import { SESSION_COOKIE_NAME } from "@/lib/authCookies";

// This app's session settings: cookie name, TTL (the package default, 12 h) and where revocations live.
//
// Revocations go to Redis when REDIS_URL is set (redis:// or rediss://). Without it they're kept in memory,
// which is fine for `npm run dev` but per-instance when deployed: a logged-out cookie keeps working on
// other instances until it expires. Production logs a warning once in that case.

const COMMAND_TIMEOUT_MS = 500;
const CONNECT_TIMEOUT_MS = 2_000;

let store: RevocationStore | undefined;

function revocations(env = process.env): RevocationStore {
  if (store) return store;
  if (env.REDIS_URL) {
    // Bounded, so a Redis outage is a fast error (readSession then fails open) rather than a hung page.
    const client = new Redis(env.REDIS_URL, { commandTimeout: COMMAND_TIMEOUT_MS, connectTimeout: CONNECT_TIMEOUT_MS, maxRetriesPerRequest: 1 });
    client.on("error", (err) => log("error", "redis.error", { cause: err.name }));
    store = redisRevocations(client, { prefix: env.REDIS_KEY_PREFIX || "nul-dashboard:" });
  } else {
    if (env.NODE_ENV === "production") log("warn", "auth.revocations_in_memory", { hint: "set REDIS_URL so logout revokes on every instance" });
    store = memoryRevocations();
  }
  return store;
}

// Null without SESSION_SECRET: nobody can sign in.
export function authSettings(): SessionSettings | null {
  const secret = sessionSecret();
  if (!secret) return null;
  return sessionSettings({ secret, cookieName: SESSION_COOKIE_NAME, revocations: revocations(), secure: process.env.NODE_ENV === "production" });
}

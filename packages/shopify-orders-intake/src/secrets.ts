// Encrypted per-store Shopify credentials: the Admin API access token and the webhook signing secret,
// set at runtime (an admin page, a one-off script) instead of env. AES-256-GCM, stored as
// "v1:iv:tag:ciphertext"; a stored value wins, env is the fallback (also when a stored value can't be
// decrypted); only the source and last 4 characters are ever reported. Provenance: AVA-REVIEW.md.
//
// Off unless SHOPIFY_SECRETS_KEY is set: then stores are configured from env alone, as before.

import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";
import { log } from "@kwikit/bff-core";
import { SECRET_KINDS, secretEnvName, type SecretKind } from "./config";

type Env = Record<string, string | undefined>;

export interface StoredSecret {
  enc: string;
  last4: string;
  updatedAt: string;
  // Who set it, for the status view. Never logged.
  updatedBy: string | null;
}

export type StoredSecrets = Record<string, Partial<Record<SecretKind, StoredSecret>>>;

// Where the encrypted values live. The package ships a Postgres one (`/drizzle`) and an in-memory one.
export interface SecretStore {
  readAll(): Promise<StoredSecrets>;
  // null deletes the stored value, so env applies again.
  put(storeKey: string, kind: SecretKind, secret: StoredSecret | null): Promise<void>;
}

export type SecretSource = "stored" | "env";

export interface SecretStatus {
  source: SecretSource | null;
  last4: string | null;
  updatedAt: string | null;
  updatedBy: string | null;
  // A stored value exists but can't be decrypted (usually SHOPIFY_SECRETS_KEY changed): set it again.
  undecryptable: boolean;
}

// The 32-byte AES key derived from SHOPIFY_SECRETS_KEY, or null when it's unset (env only).
// A key of its own, not SESSION_SECRET: rotating sessions mustn't make the stored tokens unreadable.
export function secretsKeyFromEnv(env: Env = process.env): Buffer | null {
  const secret = env.SHOPIFY_SECRETS_KEY?.trim();
  if (!secret) return null;
  if (secret.length < 32) throw new Error("SHOPIFY_SECRETS_KEY must be at least 32 characters (e.g. openssl rand -base64 32)");
  return createHash("sha256").update(`shopify-orders-intake:store-secrets:${secret}`).digest();
}

export function encryptSecret(plain: string, key: Buffer): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const ct = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  return ["v1", iv.toString("base64"), cipher.getAuthTag().toString("base64"), ct.toString("base64")].join(":");
}

// Throws on another key or a tampered value (GCM checks the tag).
export function decryptSecret(blob: string, key: Buffer): string {
  const [version, iv, tag, ct] = String(blob).split(":");
  if (version !== "v1" || !iv || !tag || !ct) throw new Error("Unknown secret format");
  const decipher = createDecipheriv("aes-256-gcm", key, Buffer.from(iv, "base64"));
  decipher.setAuthTag(Buffer.from(tag, "base64"));
  return Buffer.concat([decipher.update(Buffer.from(ct, "base64")), decipher.final()]).toString("utf8");
}

export interface StoreSecretsOptions {
  store: SecretStore;
  key: Buffer;
  env?: Env;
  // Short, so every instance sees a change within seconds without a database read per webhook.
  cacheTtlMs?: number;
  now?: () => number;
}

const STORE_KEY = /^[a-z0-9]{1,20}$/;

export function createStoreSecrets(options: StoreSecretsOptions) {
  const ttl = options.cacheTtlMs ?? 30_000;
  const now = options.now ?? Date.now;
  let cache: { value: StoredSecrets; at: number } | null = null;

  function clearCache() {
    cache = null;
  }

  async function readStored(): Promise<StoredSecrets> {
    if (cache && now() - cache.at < ttl) return cache.value;
    const value = await options.store.readAll();
    cache = { value, at: now() };
    return value;
  }

  // The value to use for a store: the stored one when present and decryptable, else env.
  async function get(storeKey: string, kind: SecretKind): Promise<{ value: string | null; source: SecretSource | null }> {
    let stored: StoredSecret | null = null;
    try {
      stored = (await readStored())[storeKey]?.[kind] ?? null;
    } catch (err) {
      // Database hiccup: env rather than failing the webhook or sync outright.
      log("warn", "orders_intake.secrets_read_failed", { storeKey, kind, error: err instanceof Error ? err.name : "unknown" });
    }
    if (stored?.enc) {
      try {
        return { value: decryptSecret(stored.enc, options.key), source: "stored" };
      } catch {
        log("warn", "orders_intake.secret_undecryptable", { storeKey, kind });
      }
    }
    const env = (options.env ?? process.env)[secretEnvName(storeKey, kind)]?.trim();
    return env ? { value: env, source: "env" } : { value: null, source: null };
  }

  // Sets or clears stored values for one store: kind → value to save, or "" / null to clear (env
  // applies again). Kinds left out are untouched.
  async function set(storeKey: string, changes: Partial<Record<SecretKind, string | null>>, updatedBy: string | null = null): Promise<void> {
    if (storeKey !== "default" && !STORE_KEY.test(storeKey)) throw new Error(`Unknown store key "${storeKey}"`);
    clearCache();
    const kinds = SECRET_KINDS.filter((kind) => kind in changes);
    for (const kind of kinds) {
      const raw = changes[kind];
      await options.store.put(storeKey, kind, raw == null || raw === ""
        ? null
        : { enc: encryptSecret(raw, options.key), last4: raw.slice(-4), updatedAt: new Date(now()).toISOString(), updatedBy });
    }
    clearCache();
    log("info", "orders_intake.secrets_updated", { storeKey, kinds });
  }

  // Safe to display: where each value comes from, its last 4 characters and who set it. Never the value.
  async function status(storeKeys: string[]): Promise<Record<string, Record<SecretKind, SecretStatus>>> {
    const stored = await readStored();
    const out: Record<string, Record<SecretKind, SecretStatus>> = {};
    for (const storeKey of storeKeys) {
      out[storeKey] = {} as Record<SecretKind, SecretStatus>;
      for (const kind of SECRET_KINDS) {
        const entry = stored[storeKey]?.[kind] ?? null;
        const { value, source } = await get(storeKey, kind);
        out[storeKey][kind] = {
          source,
          last4: value ? value.slice(-4) : null,
          updatedAt: source === "stored" ? (entry?.updatedAt ?? null) : null,
          updatedBy: source === "stored" ? (entry?.updatedBy ?? null) : null,
          undecryptable: Boolean(entry?.enc) && source !== "stored",
        };
      }
    }
    return out;
  }

  return { get, set, status, clearCache };
}

export type StoreSecrets = ReturnType<typeof createStoreSecrets>;

export function createMemorySecretStore(): SecretStore & { rows: StoredSecrets } {
  const rows: StoredSecrets = {};
  return {
    rows,
    async readAll() {
      return structuredClone(rows);
    },
    async put(storeKey, kind, secret) {
      if (!secret) {
        delete rows[storeKey]?.[kind];
        return;
      }
      (rows[storeKey] ??= {})[kind] = secret;
    },
  };
}

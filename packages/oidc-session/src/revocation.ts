// Server-side session revocation: logout records the session's jti until the cookie would have expired,
// so a copied cookie stops working at once instead of at expiry.
//
// The store must be shared by every server instance, so production uses Redis. The in-memory store is for
// development and tests: on serverless hosting each instance has its own, and a revocation is only seen
// by the instance that recorded it.

export interface RevocationStore {
  isRevoked(jti: string): Promise<boolean>;
  // ttlMs: how long the session could still be used. Positive.
  revoke(jti: string, ttlMs: number): Promise<void>;
}

// The two Redis commands the store needs, in ioredis's signature. node-redis and @upstash/redis need a
// two-line adapter (see SKILL.md).
export interface RedisLike {
  get(key: string): Promise<string | null>;
  set(key: string, value: string, mode: "PX", ttlMs: number): Promise<unknown>;
}

export interface RedisRevocationOptions {
  // Prepended to every key, so apps can share one Redis instance. Include your own separator.
  prefix?: string;
}

export function redisRevocations(client: RedisLike, { prefix = "" }: RedisRevocationOptions = {}): RevocationStore {
  const key = (jti: string) => `${prefix}rev:${jti}`;
  return {
    async isRevoked(jti) {
      return (await client.get(key(jti))) !== null;
    },
    async revoke(jti, ttlMs) {
      await client.set(key(jti), "1", "PX", Math.max(1, Math.ceil(ttlMs)));
    },
  };
}

export function memoryRevocations({ now = Date.now }: { now?: () => number } = {}): RevocationStore {
  const revoked = new Map<string, number>();
  return {
    async isRevoked(jti) {
      const expiresAt = revoked.get(jti);
      if (expiresAt === undefined) return false;
      if (expiresAt > now()) return true;
      revoked.delete(jti);
      return false;
    },
    async revoke(jti, ttlMs) {
      revoked.set(jti, now() + ttlMs);
      for (const [k, expiresAt] of revoked) if (expiresAt <= now()) revoked.delete(k);
    },
  };
}

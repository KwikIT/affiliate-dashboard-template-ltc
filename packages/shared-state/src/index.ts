// Shared state for affiliate dashboards: TTL-only key-value, distributed locks and a rate limiter, on Redis
// (production) or in memory (development and tests). Lifted from AVA's lib/sharedState.js.

export { memoryBackend, redisBackend, type RedisLike, type StateBackend } from "./backend";
export {
  ThrottleTimeoutError,
  createSharedState,
  type Lock,
  type RateLimitOptions,
  type RateLimitResult,
  type SharedState,
  type SharedStateOptions,
  type ThrottleOptions,
  type WithLockOptions,
  type WithLockResult,
} from "./state";

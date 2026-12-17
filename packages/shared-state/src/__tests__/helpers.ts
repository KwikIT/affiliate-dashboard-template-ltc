import { randomUUID } from "node:crypto";
import { afterAll } from "vitest";
import { memoryBackend, redisBackend, type RedisLike } from "../backend";
import { createSharedState, type SharedStateOptions } from "../state";

// Every suite runs against the memory backend, and against a real Redis when SHARED_STATE_TEST_REDIS_URL
// is set (e.g. redis://localhost:6379/15). The Redis run uses real time, so TTLs in tests stay short.
export interface Harness {
  name: "memory" | "redis";
  state(options?: Omit<SharedStateOptions, "backend" | "redis">): ReturnType<typeof createSharedState>;
  // Lets `ms` pass: moves the fake clock (memory) or waits (Redis).
  advance(ms: number): Promise<void>;
}

const REDIS_URL = process.env.SHARED_STATE_TEST_REDIS_URL;
const clients: { quit(): Promise<unknown> }[] = [];
afterAll(async () => { await Promise.all(clients.map((client) => client.quit())); });

function memoryHarness(): Harness {
  let clock = 1_000_000;
  const now = () => clock;
  return {
    name: "memory",
    state: (options = {}) => createSharedState({ now, backend: memoryBackend({ now }), ...options }),
    advance: async (ms) => { clock += ms; },
  };
}

async function redisHarness(url: string): Promise<Harness> {
  const { Redis } = await import("ioredis");
  const client = new Redis(url);
  clients.push(client);
  const redis: RedisLike = client; // ioredis fits RedisLike without an adapter
  const run = randomUUID().slice(0, 8);
  return {
    name: "redis",
    state: (options = {}) => createSharedState({ backend: redisBackend(redis), prefix: `test:${run}:`, ...options }),
    advance: (ms) => new Promise((resolve) => setTimeout(resolve, ms + 25)),
  };
}

export const harnesses: Harness[] = [memoryHarness(), ...(REDIS_URL ? [await redisHarness(REDIS_URL)] : [])];

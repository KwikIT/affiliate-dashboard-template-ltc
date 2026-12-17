// Shared HTTP transport for every upstream client (ByDesign, Shopify, NetFi).
//
// - Timeout on every attempt.
// - Retries with exponential backoff, only for calls that are safe to repeat.
//   A Retry-After header on 429/503 is honoured, up to MAX_RETRY_AFTER_MS.
// - One log line per attempt, without headers, query strings or bodies.
//
// It returns the Response for the client to interpret (2xx, and 4xx other than 429).
// It throws a BffError when the upstream can't be reached, times out, or keeps answering 429/5xx.

import { BffError } from "./errors";
import { log, type LogLevel } from "./log";

const DEFAULT_TIMEOUT_MS = 10_000;
const DEFAULT_RETRIES = 2;
const BACKOFF_BASE_MS = 200;
// Longer Retry-After waits are capped: a page request shouldn't hang on one upstream.
const MAX_RETRY_AFTER_MS = 5_000;
const RETRY_STATUSES = new Set([429, 500, 502, 503, 504]);

export interface RequestOptions {
  // Name used in logs and errors, e.g. "bydesign".
  upstream: string;
  method?: "GET" | "POST";
  headers?: Record<string, string>;
  body?: string;
  timeoutMs?: number;
  // Extra attempts after the first one.
  retries?: number;
  // GET is always retried. Set this for POSTs that are safe to repeat (e.g. GraphQL queries).
  idempotent?: boolean;
  // Overridable in tests so retries don't actually wait.
  sleep?: (ms: number) => Promise<void>;
  logLevel?: LogLevel;
}

export async function request(url: string, options: RequestOptions): Promise<Response> {
  const {
    upstream,
    method = "GET",
    timeoutMs = DEFAULT_TIMEOUT_MS,
    retries = DEFAULT_RETRIES,
    sleep = wait,
  } = options;

  const canRetry = method === "GET" || options.idempotent === true;
  const maxAttempts = canRetry ? retries + 1 : 1;
  const path = new URL(url).pathname;

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    const isLastAttempt = attempt === maxAttempts;
    const startedAt = Date.now();
    let retryAfterMs = 0;

    try {
      const response = await fetch(url, {
        method,
        headers: options.headers,
        body: options.body,
        signal: AbortSignal.timeout(timeoutMs),
        cache: "no-store",
      });

      log("debug", "upstream_request", {
        upstream, method, path, status: response.status, ms: Date.now() - startedAt, attempt,
      }, options.logLevel);

      if (!RETRY_STATUSES.has(response.status)) return response;
      if (isLastAttempt) throw errorForStatus(upstream, response.status, await response.text().catch(() => ""));
      retryAfterMs = parseRetryAfter(response.headers.get("retry-after"));
    } catch (err) {
      // Our own errors (thrown just above) pass straight through.
      if (err instanceof BffError) throw err;

      const failure = errorForNetworkFailure(upstream, err);
      log("warn", "upstream_failed", {
        upstream, method, path, code: failure.code, ms: Date.now() - startedAt, attempt,
      }, options.logLevel);

      if (isLastAttempt) throw failure;
    }

    await sleep(Math.max(backoffMs(attempt), retryAfterMs));
  }

  // Not reachable: the last attempt always returns or throws.
  throw new BffError("INTERNAL", { upstream });
}

// A retryable status that kept coming back. The start of the body goes into the detail (logged,
// never sent to the FE), so an upstream trace ID or error message isn't lost.
function errorForStatus(upstream: string, status: number, body: string): BffError {
  const code = status === 429 ? "UPSTREAM_RATE_LIMITED" : "UPSTREAM_UNAVAILABLE";
  const text = body.trim().replace(/^"|"$/g, "").slice(0, 300);
  return new BffError(code, { upstream, detail: text ? `HTTP ${status}: ${text}` : `HTTP ${status}` });
}

// The request never got a response: timeout, refused connection, DNS failure...
function errorForNetworkFailure(upstream: string, err: unknown): BffError {
  const timedOut = err instanceof Error && err.name === "TimeoutError";
  const code = timedOut ? "UPSTREAM_TIMEOUT" : "UPSTREAM_UNAVAILABLE";
  return new BffError(code, { upstream, detail: err instanceof Error ? err.name : "fetch failed" });
}

// Exponential backoff with full jitter: a random wait of up to 200ms, 400ms, 800ms...
function backoffMs(attempt: number): number {
  return Math.random() * BACKOFF_BASE_MS * 2 ** (attempt - 1);
}

// Retry-After in seconds or as an HTTP date; 0 when absent or unreadable.
function parseRetryAfter(value: string | null): number {
  if (!value) return 0;
  const seconds = Number(value);
  const ms = Number.isFinite(seconds) ? seconds * 1000 : Date.parse(value) - Date.now();
  return Number.isFinite(ms) && ms > 0 ? Math.min(ms, MAX_RETRY_AFTER_MS) : 0;
}

function wait(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

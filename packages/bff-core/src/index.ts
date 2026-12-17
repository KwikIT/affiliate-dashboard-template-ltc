// Shared plumbing for every upstream client in an affiliate dashboard BFF:
// HTTP transport, the error contract the FE receives, a short-lived cache and structured logs.

export { createCache, createMemoryStore, type CacheOptions, type CacheStore, type MemoryStoreOptions } from "./cache";
export { BffError, errorResponse, type BffErrorOptions, type ErrorCode } from "./errors";
export { request, type RequestOptions } from "./http";
export { log, type LogLevel } from "./log";
export { requireHttps } from "./url";

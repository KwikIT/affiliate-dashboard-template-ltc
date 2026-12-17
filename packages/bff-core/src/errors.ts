// The BFF error type and the error contract the FE receives:
//   { error: { code, message, retryable } }

import { log } from "./log";

// Every code the FE can receive: its HTTP status, whether retrying may help,
// and a message that is safe to show to a rep.
const ERROR_CODES = {
  BAD_REQUEST: {
    status: 400,
    retryable: false,
    message: "That request isn't valid.",
  },
  NOT_FOUND: {
    status: 404,
    retryable: false,
    message: "We couldn't find that record.",
  },
  FORBIDDEN: {
    status: 403,
    retryable: false,
    message: "You don't have access to this record.",
  },
  UPSTREAM_DENIED: {
    status: 502,
    retryable: false,
    message: "This data isn't available to the back office yet.",
  },
  UPSTREAM_ERROR: {
    status: 502,
    retryable: true,
    message: "Something went wrong loading this data. Try again.",
  },
  UPSTREAM_UNAVAILABLE: {
    status: 503,
    retryable: true,
    message: "This data is temporarily unavailable. Try again in a moment.",
  },
  UPSTREAM_TIMEOUT: {
    status: 504,
    retryable: true,
    message: "This is taking longer than usual. Try again in a moment.",
  },
  UPSTREAM_RATE_LIMITED: {
    status: 503,
    retryable: true,
    message: "Too many requests right now. Try again in a moment.",
  },
  NOT_CONFIGURED: {
    status: 503,
    retryable: false,
    message: "This data source isn't set up yet.",
  },
  INTERNAL: {
    status: 500,
    retryable: false,
    message: "Something went wrong on our side.",
  },
} as const;

export type ErrorCode = keyof typeof ERROR_CODES;

export interface BffErrorOptions {
  // Which upstream failed, e.g. "bydesign".
  upstream?: string;
  // Raw upstream message or trace ID. Logged only, never sent to the FE.
  detail?: string;
  // Overrides the code's default retryable flag.
  retryable?: boolean;
}

export class BffError extends Error {
  readonly code: ErrorCode;
  readonly status: number;
  readonly retryable: boolean;
  readonly upstream?: string;
  readonly detail?: string;

  constructor(code: ErrorCode, options: BffErrorOptions = {}) {
    const definition = ERROR_CODES[code];
    super(definition.message);

    this.name = "BffError";
    this.code = code;
    this.status = definition.status;
    this.retryable = options.retryable ?? definition.retryable;
    this.upstream = options.upstream;
    this.detail = options.detail;
  }
}

// Turns any thrown value into an error response for the FE.
// Anything that isn't a BffError becomes INTERNAL, so its details never leak.
export function errorResponse(err: unknown): Response {
  if (err instanceof BffError) return toResponse(err);

  log("error", "unhandled_error", { error: err instanceof Error ? err.name : typeof err });
  return toResponse(new BffError("INTERNAL"));
}

function toResponse(err: BffError): Response {
  const body = {
    error: { code: err.code, message: err.message, retryable: err.retryable },
  };
  return Response.json(body, { status: err.status });
}

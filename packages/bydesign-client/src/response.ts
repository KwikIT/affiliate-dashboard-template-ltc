// Reads a ByDesign response and turns every known error shape into a BffError.
//
// ByDesign often reports errors as HTTP 200 with a message instead of data.
// The shapes below were all seen in the sandbox (F3, rounds 1 and 2):
// - Plain text:     "The Rep DID entered cannot be found."
// - Message JSON:   { "Message": "Security access rights have been denied." }
// - Trace-ID fault: "We have encountered an issue. Please use Trace ID ... when reporting this issue."
// - Envelope:       { "IsSuccessful": false, ... }
// - Envelope:       { "IsSuccessful": true, "Value": { "ErrorMessage": "..." } }

import { BffError, type ErrorCode } from "@kwikit/bff-core";

export const UPSTREAM = "bydesign";

// Keys of an ASP.NET error body. An object with only these keys is an error, not data.
const ERROR_BODY_KEYS = new Set(["Message", "MessageDetail", "ExceptionMessage", "ExceptionType", "StackTrace"]);

// Returns the parsed JSON (may be null), or throws a BffError.
export async function readByDesignResponse(response: Response): Promise<unknown> {
  if (!response.ok) throw await errorForStatus(response);

  const contentType = response.headers.get("content-type") ?? "";
  const body = await response.text();

  if (contentType.includes("text/plain")) throw errorFromMessage(body.trim());
  if (!contentType.includes("json")) throw byDesignError("UPSTREAM_ERROR", `unexpected content-type ${contentType}`);

  const data: unknown = body ? JSON.parse(body) : null;
  throwOnErrorPayload(data);
  return data;
}

export function byDesignError(code: ErrorCode, detail: string, retryable?: boolean): BffError {
  return new BffError(code, { upstream: UPSTREAM, detail, retryable });
}

// Keeps ByDesign's message in the detail (e.g. "HTTP 401: Security access rights have been denied."),
// so the logs say why, not just the status. A 401 on one endpoint while others work means the
// Freedom API account lacks permission for it.
async function errorForStatus(response: Response): Promise<BffError> {
  const { status } = response;
  const detail = `HTTP ${status}${await errorText(response)}`;
  if (status === 401 || status === 403) return byDesignError("UPSTREAM_DENIED", detail);
  if (status === 404) return byDesignError("NOT_FOUND", detail);
  return byDesignError("UPSTREAM_ERROR", detail);
}

// ": <message>" from an error body, or "". Short, since it's logged.
async function errorText(response: Response): Promise<string> {
  const body = (await response.text().catch(() => "")).trim();
  if (!body) return "";
  let message = body;
  try {
    const parsed: unknown = JSON.parse(body);
    if (typeof parsed === "string") message = parsed;
    else if (parsed && typeof parsed === "object" && typeof (parsed as { Message?: unknown }).Message === "string") {
      message = (parsed as { Message: string }).Message;
    }
  } catch {
    // Not JSON: keep the text.
  }
  return `: ${message.slice(0, 300)}`;
}

// Error shapes that arrive as valid JSON with HTTP 200.
function throwOnErrorPayload(data: unknown) {
  if (!data || typeof data !== "object" || Array.isArray(data)) return;
  const payload = data as Record<string, unknown>;

  const isErrorBody = typeof payload.Message === "string" && Object.keys(payload).every((key) => ERROR_BODY_KEYS.has(key));
  if (isErrorBody) throw errorFromMessage(payload.Message as string);

  if (payload.IsSuccessful === false) throw byDesignError("UPSTREAM_ERROR", "IsSuccessful: false", false);

  const value = payload.Value as Record<string, unknown> | null | undefined;
  if (value && typeof value.ErrorMessage === "string" && value.ErrorMessage) {
    throw byDesignError("UPSTREAM_ERROR", value.ErrorMessage, false);
  }
}

// Picks an error code from ByDesign's message text.
function errorFromMessage(message: string): BffError {
  if (/trace id/i.test(message)) return byDesignError("UPSTREAM_ERROR", message);
  if (/denied|credentials/i.test(message)) return byDesignError("UPSTREAM_DENIED", message);
  if (/cannot be found|not found|no http resource/i.test(message)) return byDesignError("NOT_FOUND", message);
  return byDesignError("UPSTREAM_ERROR", message, false);
}

// The app's wiring for the /admin/stores page and its API (src/server/bff/shopifyStores.ts holds the logic).

import { BffError, errorResponse } from "@kwikit/bff-core";
import { getSession } from "@/lib/auth";
import { requestScope } from "@/server/scope";
import { requireAdmin } from "@kwikit/rep-scope";
import { ordersIntake, storeRegistry, storeSecrets } from "./ordersIntake";
import { StoreInputError, createStoreAdmin, type StoreAdmin } from "./shopifyStores";

export const NO_STORE = { "Cache-Control": "no-store" };

// Throws NOT_CONFIGURED without SHOPIFY_SECRETS_KEY: admin stores keep their tokens encrypted, never in env.
export function storeAdmin(): StoreAdmin {
  const secrets = storeSecrets();
  if (!secrets) throw new BffError("NOT_CONFIGURED", { upstream: "shopify", detail: "SHOPIFY_SECRETS_KEY is not set" });
  return createStoreAdmin({ registry: storeRegistry(), secrets, intake: ordersIntake });
}

// The signed-in admin's RepDID; FORBIDDEN for anyone else (REP_SCOPE_ADMIN_REP_DIDS).
export async function requireStoreAdmin(): Promise<string> {
  const session = await getSession();
  if (!session) throw new BffError("FORBIDDEN");
  const scope = requestScope(session);
  requireAdmin(scope);
  return scope.self;
}

// Form errors → 400 { error, fields: { field: message } }; the rest → the usual error body.
export async function storeErrorResponse(err: unknown): Promise<Response> {
  if (err instanceof StoreInputError) {
    const { error } = (await errorResponse(new BffError("BAD_REQUEST")).json()) as { error: unknown };
    return Response.json({ error, fields: { [err.field]: err.message } }, { status: 400, headers: NO_STORE });
  }
  return errorResponse(err);
}

export async function readJson(req: Request): Promise<Record<string, unknown>> {
  try {
    const body: unknown = await req.json();
    if (typeof body === "object" && body !== null && !Array.isArray(body)) return body as Record<string, unknown>;
  } catch {
    // fall through
  }
  throw new BffError("BAD_REQUEST");
}

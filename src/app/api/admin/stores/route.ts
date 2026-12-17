// /api/admin/stores — the Shopify stores this dashboard reads orders from. Admins only (REP_SCOPE_ADMIN_REP_DIDS).
//
//   GET   200 { stores: StoreView[] }   env stores (read-only) and admin stores; secrets as last 4 only
//   POST  { key, shopDomain, apiVersion?, market?, adminToken, webhookSecret }
//         201 { store }                 token checked, secrets saved encrypted, webhooks registered;
//                                       the first sync of its orders runs after the response
//         400 BAD_REQUEST + fields      a field to fix (bad token, missing scope, key taken…)
//   403 not an admin · 503 SHOPIFY_SECRETS_KEY or DATABASE_URL not set · 502 Shopify down
//
// Never log the body: it carries the token and the secret.

import { after } from "next/server";
import { NO_STORE, readJson, requireStoreAdmin, storeAdmin, storeErrorResponse } from "@/server/bff/storeAdminWiring";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

export async function GET() {
  try {
    await requireStoreAdmin();
    return Response.json({ stores: await storeAdmin().list() }, { headers: NO_STORE });
  } catch (err) {
    return storeErrorResponse(err);
  }
}

export async function POST(req: Request) {
  try {
    const by = await requireStoreAdmin();
    const body = await readJson(req);
    const { store, background } = await storeAdmin().add(body, by, new URL(req.url).origin);
    after(background);
    return Response.json({ store }, { status: 201, headers: NO_STORE });
  } catch (err) {
    return storeErrorResponse(err);
  }
}

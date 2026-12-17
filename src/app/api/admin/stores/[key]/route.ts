// PATCH /api/admin/stores/:key — change an admin-added store. Admins only. Body, one of:
//   { adminToken?, webhookSecret? }   replace credentials (a new token is checked against the store first)
//   { status: "active" | "disabled" } disable: deletes its webhooks, its orders stay; enable: registers them again
// 200 { store } · 400 BAD_REQUEST (+ fields) · 403 · 404 unknown or env store · 503 · 502
//
// Env stores can't be changed here: change their env vars. Never log the body.

import { BffError } from "@kwikit/bff-core";
import { NO_STORE, readJson, requireStoreAdmin, storeAdmin, storeErrorResponse } from "@/server/bff/storeAdminWiring";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function PATCH(req: Request, { params }: { params: Promise<{ key: string }> }) {
  try {
    const by = await requireStoreAdmin();
    const { key } = await params;
    const body = await readJson(req);
    const admin = storeAdmin();
    if ("status" in body) {
      if (body.status !== "active" && body.status !== "disabled") throw new BffError("BAD_REQUEST");
      return Response.json({ store: await admin.setStatus(key, body.status, by, new URL(req.url).origin) }, { headers: NO_STORE });
    }
    return Response.json({ store: await admin.updateSecrets(key, body, by) }, { headers: NO_STORE });
  } catch (err) {
    return storeErrorResponse(err);
  }
}

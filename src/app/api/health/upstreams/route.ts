// GET /api/health/upstreams
// Public (see middleware.ts). Returns status and latency per upstream; 503 when a configured upstream fails.

import { checkUpstreams } from "@/server/bff/health";

export const dynamic = "force-dynamic";

export async function GET() {
  const result = await checkUpstreams();

  return Response.json(
    { ...result, time: new Date().toISOString() },
    { status: result.ok ? 200 : 503, headers: { "Cache-Control": "no-store" } },
  );
}

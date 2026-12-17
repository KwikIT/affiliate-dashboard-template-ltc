import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getSession, requireAuth } from "@/lib/auth";
import { requestScope } from "@/server/scope";
import { StoresClient } from "./StoresClient";

export const metadata: Metadata = { title: "Shopify stores" };
export const dynamic = "force-dynamic";

// Admins only (REP_SCOPE_ADMIN_REP_DIDS). Others get a 404, so the page doesn't advertise itself.
// The /api/admin/stores routes check again.
export default async function Page() {
  await requireAuth();
  const session = await getSession();
  if (!session || !requestScope(session).isAdmin) notFound();
  return <StoresClient />;
}

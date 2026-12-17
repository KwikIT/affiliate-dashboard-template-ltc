import type { Metadata } from "next";
import { Suspense } from "react";
import { getData, getMe } from "@/lib/data";
import { buildTreeNodes } from "./nodes";
import { TreeClient } from "./TreeClient";

export const metadata: Metadata = { title: "Downline Tree" };

export default function Page() {
  const ds = getData();
  const me = getMe(ds);
  const nodes = buildTreeNodes(ds);
  return (
    <Suspense fallback={<main className="nf-main is-wide"><div className="nf-skeleton" style={{ height: 480, borderRadius: 12 }} /></main>}>
      <TreeClient nodes={nodes} meId={me.id} today={ds.today} />
    </Suspense>
  );
}

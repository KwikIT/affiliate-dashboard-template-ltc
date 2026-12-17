"use client";
import dynamic from "next/dynamic";
import type { TreeNode } from "../tree/nodes";
import s from "./explorer.module.css";

/* three.js touches `window` and WebGL, so the scene is loaded on the client only. */
const ExplorerScene = dynamic(() => import("./ExplorerScene").then((m) => m.ExplorerScene), {
  ssr: false,
  loading: () => (
    <main className="nf-main is-wide">
      <div className="nf-skeleton" style={{ height: 40, width: 320 }} />
      <div className={s.shell}><div className={s.loading}><div className="nf-skeleton" style={{ width: 40, height: 40, borderRadius: 999 }} /><span className="nf-row-meta">Building your organization in 3D…</span></div></div>
    </main>
  ),
});

export function ExplorerClient(props: { nodes: TreeNode[]; meId: string }) {
  return <ExplorerScene {...props} />;
}

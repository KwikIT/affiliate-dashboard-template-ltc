"use client";
import { useEffect, useState } from "react";
import { RANKS, ACTIVE_PVQ } from "@/lib/data/compplan";
import { cx, num } from "@/lib/format";
import type { TreeNode } from "./nodes";
import { rankTier } from "./nodes";
import s from "./tree.module.css";

export type ById = Record<string, TreeNode>;
export interface ToastMsg { title: string; body: string }

/** Under 960px the page switches to the phone drill-down pattern. Starts false so server and first client render agree. */
export function useIsMobile() {
  const [m, setM] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia("(max-width: 959px)");
    const f = () => setM(mq.matches);
    f();
    mq.addEventListener("change", f);
    return () => mq.removeEventListener("change", f);
  }, []);
  return m;
}

export const tierClass: Record<ReturnType<typeof rankTier>, string> = {
  neutral: s.tNeutral, success: s.tSuccess, info: s.tInfo, brand: s.tBrand, purple: s.tPurple,
};

export function RankPill({ idx, full, className }: { idx: number; full?: boolean; className?: string }) {
  const r = RANKS[idx] ?? RANKS[0];
  return <span className={cx(s.rankPill, tierClass[rankTier(idx)], className)}>{full ? r.name : r.abbr}</span>;
}

export function statusOf(n: TreeNode): { label: string; tone: "success" | "warning" | "danger" } {
  if (n.cancelled) return { label: "Cancelled", tone: "danger" };
  if (n.active) return { label: "Active for commissions", tone: "success" };
  return { label: `Below ${ACTIVE_PVQ} PV-Q`, tone: "warning" };
}

/** Everyone above `id` in placement order, from the top of the tree down to the direct upline. */
export function ancestorsOf(id: string, byId: ById): TreeNode[] {
  const out: TreeNode[] = [];
  let cur = byId[id];
  while (cur && cur.placementId && byId[cur.placementId]) {
    cur = byId[cur.placementId];
    out.unshift(cur);
  }
  return out;
}

export function positionLabel(n: TreeNode, meId: string): string {
  if (n.id === meId) return "Your position";
  return `${n.side === "L" ? "Left" : "Right"} leg · level ${n.depth}`;
}

export function openPositions(n: TreeNode): number {
  return (n.leftChildId ? 0 : 1) + (n.rightChildId ? 0 : 1);
}

/** Requirement line for the rank ladder, generated from the comp plan table. */
export function rankReq(idx: number): string {
  const r = RANKS[idx];
  if (idx === 0) return "No requirement — everyone starts here";
  const parts: string[] = [];
  if (r.wklq > 0) parts.push(`${num(r.wklq)} WKL-Q`);
  if (r.psLeft > 0) parts.push(r.psLeft === r.psRight ? `${r.psLeft} active personally sponsored on each leg` : `${r.psLeft} left / ${r.psRight} right active personally sponsored`);
  if (r.psActive > 0) parts.push(`${r.psActive} active personally sponsored in total`);
  if (r.psCoach > 0) parts.push(`${r.psCoach} personally sponsored paid as Coach or above`);
  if (r.psAmb > 0) parts.push(`${r.psAmb} personally sponsored paid as Ambassador or above`);
  if (idx === 1) parts.unshift(`Active (${ACTIVE_PVQ} PV-Q)`);
  return parts.join(" + ");
}

/** Legend by rank tier — the tiers match the badge tones used across the app. */
export const RANK_LEGEND: { label: string; tier: ReturnType<typeof rankTier> }[] = (() => {
  const groups: Record<string, { label: string; tier: ReturnType<typeof rankTier>; names: string[] }> = {};
  for (const r of RANKS) {
    const t = rankTier(r.idx);
    (groups[t] ??= { label: "", tier: t, names: [] }).names.push(r.abbr);
  }
  return Object.values(groups).map((g) => ({ tier: g.tier, label: g.names.length > 2 ? `${g.names[0]} – ${g.names[g.names.length - 1]}` : g.names.join(" · ") }));
})();

export function Toast({ toast, onClose }: { toast: ToastMsg | null; onClose: () => void }) {
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(onClose, 4200);
    return () => clearTimeout(t);
  }, [toast, onClose]);
  if (!toast) return null;
  return (
    <div className={s.toast} role="status">
      <span className="nf-icon-tile is-success" style={{ width: 32, height: 32 }} aria-hidden="true">
        <svg width="18" height="18" viewBox="0 0 256 256" fill="currentColor"><path d="M173.66 98.34a8 8 0 0 1 0 11.32l-56 56a8 8 0 0 1-11.32 0l-24-24a8 8 0 0 1 11.32-11.32L112 148.69l50.34-50.35a8 8 0 0 1 11.32 0ZM232 128A104 104 0 1 1 128 24a104.11 104.11 0 0 1 104 104Zm-16 0a88 88 0 1 0-88 88 88.1 88.1 0 0 0 88-88Z" /></svg>
      </span>
      <span style={{ display: "flex", flexDirection: "column", gap: 2, flex: "1 1 auto", minWidth: 0 }}>
        <span className="nf-row-title">{toast.title}</span>
        <span className="nf-row-meta">{toast.body}</span>
      </span>
      <button type="button" className="nf-btn is-text is-sm" onClick={onClose} aria-label="Dismiss">×</button>
    </div>
  );
}

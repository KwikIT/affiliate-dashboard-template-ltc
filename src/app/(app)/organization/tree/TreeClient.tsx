"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { MagnifyingGlass, House, Minus, Plus, PlusCircle, CheckCircle, Prohibit, Repeat, Sparkle, UserPlus, Crosshair, CaretRight, Cube } from "@phosphor-icons/react";
import { PageHead, Avatar } from "@/components/ui";
import { ACTIVE_PVQ } from "@/lib/data/compplan";
import { cx, num } from "@/lib/format";
import type { TreeNode, Rollup } from "./nodes";
import { computeRollups } from "./nodes";
import { ancestorsOf, useIsMobile, RankPill, Toast, tierClass, RANK_LEGEND, type ById, type ToastMsg } from "./treeShared";
import { TreePanel } from "./TreePanel";
import { TreeMobile } from "./TreeMobile";
import s from "./tree.module.css";

/* ─────────────────────────────────────────────────────────────
   Binary genealogy. The layout is computed here, so the SVG
   connector paths are written from the same coordinates the node
   cards are absolutely positioned at — they can never drift.
   ───────────────────────────────────────────────────────────── */
const NODE_W = 182, NODE_H = 96;
const LEAF_PITCH = 210, LEVEL_GAP = 152;
const PAD_X = 260, PAD_Y = 40;
const LEVEL_OPTIONS = [3, 4, 5, 6];

interface Placed { key: string; node: TreeNode | null; side: "L" | "R" | ""; cx: number; cy: number; d: number }
interface Link_ { x1: number; y1: number; x2: number; y2: number; midY: number; side: "L" | "R"; count: number; filled: boolean }

function layoutBinary(root: TreeNode, byId: ById, rollups: Record<string, Rollup>, levels: number, collapsed: Set<string>) {
  const leaves = 2 ** levels;
  const width = leaves * LEAF_PITCH;
  const placed: Placed[] = [];
  const links: Link_[] = [];
  const visit = (node: TreeNode | null, d: number, slot: number, side: "L" | "R" | "", key: string) => {
    const pitch = width / 2 ** d;
    const cx_ = slot * pitch + pitch / 2;
    const cy = d * LEVEL_GAP + NODE_H / 2;
    placed.push({ key, node, side, cx: cx_, cy, d });
    if (!node || d >= levels || collapsed.has(node.id)) return;
    const kids: [string | null, number, "L" | "R"][] = [[node.leftChildId, slot * 2, "L"], [node.rightChildId, slot * 2 + 1, "R"]];
    for (const [cid, kslot, sd] of kids) {
      const kpitch = width / 2 ** (d + 1);
      const kx = kslot * kpitch + kpitch / 2;
      const ky = (d + 1) * LEVEL_GAP + NODE_H / 2;
      const child = cid ? byId[cid] ?? null : null;
      links.push({ x1: cx_, y1: cy + NODE_H / 2, x2: kx, y2: ky - NODE_H / 2, midY: cy + NODE_H / 2 + (LEVEL_GAP - NODE_H) / 2, side: sd, count: child ? rollups[child.id].count : 0, filled: !!child });
      visit(child, d + 1, kslot, sd, key + (sd === "L" ? "0" : "1"));
    }
  };
  visit(root, 0, 0, "", "r");
  return { placed, links, width, height: levels * LEVEL_GAP + NODE_H };
}

const FLAG_LEGEND = [
  { label: "Active for commissions", Icon: CheckCircle, cls: s.fActive },
  { label: "Subscription (AutoShip)", Icon: Repeat, cls: s.fShip },
  { label: "New enrollment (30 days)", Icon: Sparkle, cls: s.fNew },
  { label: "Personally sponsored by you", Icon: UserPlus, cls: s.fPs },
  { label: "Cancelled", Icon: Prohibit, cls: s.fCancel },
  { label: "Open position", Icon: PlusCircle, cls: s.fOpen },
];

export function TreeClient({ nodes, meId, today }: { nodes: TreeNode[]; meId: string; today: string }) {
  void today;
  const params = useSearchParams();
  const byId = useMemo<ById>(() => Object.fromEntries(nodes.map((n) => [n.id, n])), [nodes]);
  const rollups = useMemo(() => computeRollups(nodes), [nodes]);
  const initial = params.get("focus");
  const [focusId, setFocusId] = useState(initial && byId[initial] ? initial : meId);
  const [levels, setLevels] = useState(3);
  const [zoom, setZoom] = useState(1);
  const [collapsed, setCollapsed] = useState<Set<string>>(() => new Set());
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [toast, setToast] = useState<ToastMsg | null>(null);
  const isMobile = useIsMobile();
  const canvasRef = useRef<HTMLDivElement>(null);
  const drag = useRef<{ x: number; y: number; sl: number; st: number; moved: boolean } | null>(null);
  const [dragging, setDragging] = useState(false);

  const focus = byId[focusId] ?? byId[meId];
  const notify = useCallback((t: ToastMsg) => setToast(t), []);
  const closeToast = useCallback(() => setToast(null), []);

  // Keep ?focus= in the URL so the view is shareable and the back button works.
  useEffect(() => {
    const url = focusId === meId ? "/organization/tree" : `/organization/tree?focus=${focusId}`;
    if (window.location.pathname + window.location.search !== url) window.history.replaceState(null, "", url);
  }, [focusId, meId]);

  const goFocus = useCallback((id: string) => { if (byId[id]) { setFocusId(id); setCollapsed(new Set()); setQuery(""); } }, [byId]);

  const lay = useMemo(() => layoutBinary(focus, byId, rollups, levels, collapsed), [focus, byId, rollups, levels, collapsed]);

  // Centre the root card horizontally whenever the window changes.
  useEffect(() => {
    const el = canvasRef.current;
    if (!el) return;
    el.scrollTo({ left: PAD_X + (lay.width * zoom) / 2 - el.clientWidth / 2, top: 0 });
  }, [focusId, levels, zoom, lay.width]);

  const q = query.trim().toLowerCase();
  const matches = useMemo(() => (q ? nodes.filter((n) => n.name.toLowerCase().includes(q) || n.id.toLowerCase().includes(q)) : []), [nodes, q]);
  const matchSet = useMemo(() => new Set(matches.map((m) => m.id)), [matches]);

  const ups = ancestorsOf(focus.id, byId);
  const roll = rollups[focus.id];
  const L = focus.leftChildId ? byId[focus.leftChildId] : null;
  const R = focus.rightChildId ? byId[focus.rightChildId] : null;
  const lRoll = L ? rollups[L.id] : null, rRoll = R ? rollups[R.id] : null;
  const lc = lRoll?.count ?? 0, rc = rRoll?.count ?? 0;
  const legMax = Math.max(lc, rc) || 1;
  const visibleCount = lay.placed.filter((p) => p.node).length;
  const selected = selectedId ? byId[selectedId] : null;

  // Drag-to-pan on the canvas; a card click is ignored once the pointer has moved.
  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    const el = canvasRef.current; if (!el || e.button !== 0) return;
    drag.current = { x: e.clientX, y: e.clientY, sl: el.scrollLeft, st: el.scrollTop, moved: false };
  };
  const onPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const el = canvasRef.current, d = drag.current; if (!el || !d) return;
    const dx = e.clientX - d.x, dy = e.clientY - d.y;
    // Capture only once a real drag starts, otherwise the click never reaches the card.
    if (!d.moved && Math.hypot(dx, dy) > 4) { d.moved = true; setDragging(true); el.setPointerCapture(e.pointerId); }
    if (d.moved) { el.scrollLeft = d.sl - dx; el.scrollTop = d.st - dy; }
  };
  const onPointerUp = () => { setTimeout(() => { drag.current = null; }, 0); setDragging(false); };
  const clickGuard = (fn: () => void) => () => { if (!drag.current?.moved) fn(); };

  const panel = selected && (
    <TreePanel node={selected} byId={byId} rollups={rollups} meId={meId} onFocus={goFocus} onSelect={setSelectedId} onClose={() => setSelectedId(null)} notify={notify} />
  );

  const searchBox = (
    <div className={s.searchBox}>
      <div className={s.searchField}>
        <MagnifyingGlass size={18} />
        <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Name or ID" aria-label="Find a distributor" />
      </div>
      {q && (
        <div className={cx("nf-menu", s.results)}>
          {matches.length === 0 && <div className="nf-menu-head">Nobody in your organization matches that. Try a full ID or part of a name.</div>}
          {matches.slice(0, 8).map((m) => (
            <button key={m.id} type="button" className={s.resultRow} onClick={() => { goFocus(m.id); setSelectedId(m.id); }}>
              <Avatar name={m.name} size={32} />
              <span style={{ display: "flex", flexDirection: "column", gap: 1, flex: "1 1 auto", minWidth: 0 }}>
                <span className="nf-row-title" style={{ fontSize: 13 }}>{m.name}</span>
                <span className="nf-row-meta" style={{ fontSize: 11 }}>{m.id} · {m.side ? `${m.side} leg · level ${m.depth}` : "you"} · {num(rollups[m.id].count - 1)} below</span>
              </span>
              <Crosshair size={16} color="var(--nf-text-brand)" />
            </button>
          ))}
          {matches.length > 8 && <div className="nf-menu-head">{num(matches.length - 8)} more — keep typing to narrow it down.</div>}
        </div>
      )}
    </div>
  );

  if (isMobile) {
    return (
      <main className="nf-main">
        <PageHead title="Downline" sub="Your binary placement tree. Tap a person for details, or drill into their downline." actions={<Link href="/organization/explorer" className="nf-btn is-line is-sm"><Cube size={16} />3D explorer</Link>} />
        {searchBox}
        <TreeMobile focus={focus} meId={meId} byId={byId} rollups={rollups} query={query} onFocus={goFocus} onSelect={setSelectedId} notify={notify} />
        {panel}
        <Toast toast={toast} onClose={closeToast} />
      </main>
    );
  }

  return (
    <main className={cx("nf-main is-wide", s.page)}>
      <PageHead
        title="Downline Tree"
        sub="Your binary placement tree. Click a card for the full picture, use the toggles to collapse a branch, and drag the canvas to pan."
        actions={<><Link href="/organization/explorer" className="nf-btn is-line"><Cube size={20} />Open the 3D explorer</Link><Link href="/organization" className="nf-btn is-text">Organization overview</Link></>}
      />

      <div className={s.toolbar}>
        <div className={s.crumbs}>
          {[...ups, focus].map((n, i, arr) => (
            <span key={n.id} className="nf-row" style={{ gap: 6 }}>
              {i > 0 && <span className={s.crumbSep}><CaretRight size={12} /></span>}
              {i === arr.length - 1 ? <span className={s.crumbLast}>{n.name}{n.side ? ` · ${n.side}` : ""}</span> : <button type="button" className={s.crumb} onClick={() => goFocus(n.id)}>{n.id === meId ? "You" : n.name}{n.side ? ` · ${n.side}` : ""}</button>}
            </span>
          ))}
          {ups.length > 0 && <>
            <button type="button" className={s.backTop} onClick={() => goFocus(ups[ups.length - 1].id)}>Up one level</button>
            <button type="button" className={s.backTop} onClick={() => goFocus(meId)}><House size={14} />Back to top</button>
          </>}
        </div>
        <div className={s.controls}>
          {searchBox}
          <div className={s.seg} role="group" aria-label="Levels shown">
            {LEVEL_OPTIONS.map((l) => <button key={l} type="button" className={cx(s.segBtn, levels === l && s.isOn)} onClick={() => setLevels(l)}>{l} levels</button>)}
          </div>
          <div className={s.zoom}>
            <button type="button" className={s.zoomBtn} title="Zoom out" onClick={() => setZoom((z) => Math.max(0.5, Math.round((z - 0.1) * 10) / 10))}><Minus size={16} /></button>
            <button type="button" className={s.zoomLabel} title="Reset zoom" onClick={() => setZoom(1)}>{Math.round(zoom * 100)}%</button>
            <button type="button" className={s.zoomBtn} title="Zoom in" onClick={() => setZoom((z) => Math.min(1.4, Math.round((z + 0.1) * 10) / 10))}><Plus size={16} /></button>
          </div>
        </div>
      </div>

      <div className={s.shell}>
        <div className={s.overlays}>
          <div className={s.floatCard}>
            <span className={s.floatTitle}>Leg balance from here</span>
            {[["Left leg", lRoll, focus.legQV.left, "var(--nf-chart-series-1)"], ["Right leg", rRoll, focus.legQV.right, "var(--nf-chart-series-3)"]].map(([label, rl, qv, color]) => {
              const r = rl as Rollup | null;
              return (
                <div key={label as string} className={s.legRow}>
                  <div className={s.legHead}><span><span className={s.dot} style={{ background: color as string }} />{label as string}</span><b>{num(r?.count ?? 0)} people</b></div>
                  <div className={s.bar}><span style={{ width: `${Math.max(3, ((r?.count ?? 0) / legMax) * 100).toFixed(1)}%`, background: color as string }} /></div>
                  <span className={s.legNote}>{num(qv as number)} QV · {num(r?.active ?? 0)} active</span>
                </div>
              );
            })}
            <div className={s.dashed} />
            <span className={s.weakNote}>{lc === rc ? "Both legs are even from this position." : `The weaker leg here is the ${lc < rc ? "left" : "right"} — ${num(Math.abs(lc - rc))} fewer people. Place new enrollments there.`}</span>
          </div>
          <div className={s.floatCard}>
            <span className={s.floatTitle}>Legend</span>
            {RANK_LEGEND.map((r) => <div key={r.tier} className={s.legendRow}><span className={cx(s.rankPill, tierClass[r.tier])} style={{ minWidth: 44, justifyContent: "center" }}>{r.label}</span><span>{r.tier === "neutral" ? "Associate" : r.tier === "success" ? "Promoter" : r.tier === "info" ? "Executive Promoter – Executive Coordinator" : r.tier === "brand" ? "Coach – Ambassador" : "Diamond Ambassador and above"}</span></div>)}
            <div className={s.dashed} />
            {FLAG_LEGEND.map(({ label, Icon, cls }) => <div key={label} className={s.legendRow}><span className={cx(s.mark, cls)}><Icon size={11} weight="fill" /></span><span>{label}</span></div>)}
          </div>
        </div>

        <div ref={canvasRef} className={cx(s.canvas, dragging && s.isDragging)} onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onPointerUp} onPointerCancel={onPointerUp}>
          <div className={s.stage} style={{ width: lay.width * zoom + PAD_X * 2, height: lay.height * zoom + PAD_Y * 2, padding: `${PAD_Y}px ${PAD_X}px` }}>
            <div className={s.inner} style={{ width: lay.width, height: lay.height, transform: `scale(${zoom})` }}>
              <svg className={s.svg} width={lay.width} height={lay.height} style={{ width: lay.width, height: lay.height }} aria-hidden="true">
                {lay.links.map((l, i) => (
                  <path key={`p${i}`} d={`M ${l.x1.toFixed(1)} ${l.y1.toFixed(1)} V ${l.midY.toFixed(1)} H ${l.x2.toFixed(1)} V ${l.y2.toFixed(1)}`} fill="none"
                    stroke={l.filled ? (l.side === "L" ? "var(--nf-brand-200)" : "var(--nf-tertiary-300)") : "var(--nf-neutral-300)"} strokeWidth={l.count > 0 ? 2 : 1.5} strokeLinecap="round" strokeLinejoin="round" strokeDasharray={l.filled ? undefined : "4 4"} />
                ))}
                {lay.links.filter((l) => l.count > 1).map((l, i) => {
                  const bx = (l.x1 + l.x2) / 2, by = l.midY, label = num(l.count), w = 14 + label.length * 7;
                  return (
                    <g key={`b${i}`}>
                      <rect x={bx - w / 2} y={by - 9} width={w} height={18} rx={9} fill="var(--nf-bg-canvas)" stroke={l.side === "L" ? "var(--nf-brand-200)" : "var(--nf-tertiary-300)"} strokeWidth={1} />
                      <text x={bx} y={by + 4} textAnchor="middle" style={{ fontFamily: "inherit", fontSize: 10, fontWeight: 600, fill: "var(--nf-text-subtle)" }}>{label}</text>
                    </g>
                  );
                })}
              </svg>

              {lay.placed.map((p) => {
                const left = p.cx - NODE_W / 2, top = p.cy - NODE_H / 2;
                if (!p.node) {
                  return (
                    <div key={p.key} className={s.node} style={{ left, top, width: NODE_W, height: NODE_H }}>
                      <button type="button" className={s.slot} onClick={clickGuard(() => notify({ title: "Open position", body: `This is where the enrollment flow opens, pre-set to the ${p.side === "L" ? "left" : "right"} leg under ${focus.name}.` }))}>
                        <PlusCircle size={22} color="var(--nf-neutral-400)" />
                        <span className={s.slotLabel}>Open position</span>
                        <span className={s.slotHint}>Place someone here</span>
                      </button>
                    </div>
                  );
                }
                const n = p.node;
                const r = rollups[n.id];
                const isSel = n.id === selectedId;
                const isMatch = matchSet.has(n.id);
                const hasKids = !!(n.leftChildId || n.rightChildId) && p.d < levels;
                const isCollapsed = collapsed.has(n.id);
                const ring = n.cancelled ? "var(--nf-text-danger)" : isMatch ? "var(--nf-yellow-500)" : n.active ? "var(--nf-border-success)" : "var(--nf-neutral-200)";
                return (
                  <div key={p.key} className={s.node} style={{ left, top, width: NODE_W, height: NODE_H }}>
                    <button type="button" className={cx(s.card, isSel && s.isSel, n.cancelled && s.isCancelled)} style={{ ["--ring" as string]: ring, ...(isMatch || n.cancelled ? { boxShadow: `inset 0 0 0 2px ${ring}, 0 1px 3px 0 rgba(12,17,28,0.06)` } : {}) }} onClick={clickGuard(() => setSelectedId(n.id))} aria-label={`${n.name}, ${num(n.pvq)} PV-Q`}>
                      <div className={s.cardTop}>
                        <Avatar name={n.name} size={32} />
                        <span style={{ display: "flex", flexDirection: "column", gap: 1, flex: "1 1 auto", minWidth: 0 }}>
                          <span className={s.cardName}>{n.name}</span>
                          <span className={s.cardId}>{n.id}{n.side ? `-${n.side}` : ""}</span>
                        </span>
                        <span className={cx(s.sideChip, n.id === meId ? s.sideYou : n.side === "L" ? s.sideL : s.sideR)}>{n.id === meId ? "YOU" : n.side}</span>
                      </div>
                      <div className={s.cardMid}>
                        <RankPill idx={n.rank} />
                        <span className={s.pv}>{n.pvq > 0 ? `${num(n.pvq)} PV-Q` : "—"}</span>
                      </div>
                      <div className={s.cardBot}>
                        {n.active && <span className={cx(s.flag, s.fActive)} title={`Active for commissions (≥${ACTIVE_PVQ} PV-Q)`}><CheckCircle size={9} weight="fill" /></span>}
                        {n.cancelled && <span className={cx(s.flag, s.fCancel)} title="Cancelled"><Prohibit size={9} weight="fill" /></span>}
                        {n.autoship && <span className={cx(s.flag, s.fShip)} title="Subscription (AutoShip)"><Repeat size={9} weight="fill" /></span>}
                        {n.newEnroll && <span className={cx(s.flag, s.fNew)} title="New enrollment"><Sparkle size={9} weight="fill" /></span>}
                        {n.sponsorId === meId && <span className={cx(s.flag, s.fPs)} title="Personally sponsored by you"><UserPlus size={9} weight="fill" /></span>}
                        <span className={s.team}>{r.count > 1 ? `${num(r.count - 1)} below` : "no downline"}</span>
                      </div>
                    </button>
                    {hasKids && (
                      <button type="button" className={cx(s.toggle, isCollapsed && s.isCollapsed)} title={isCollapsed ? `Expand ${num(r.count - 1)} below` : "Collapse this branch"}
                        onClick={clickGuard(() => setCollapsed((c) => { const next = new Set(c); if (next.has(n.id)) next.delete(n.id); else next.add(n.id); return next; }))}>
                        {isCollapsed ? <Plus size={14} weight="bold" /> : <Minus size={14} weight="bold" />}
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {q && matches.length > 0 && (
            <div className={s.matchBar}>
              <Crosshair size={18} color="var(--nf-green-300)" />
              <span><span className="nf-semibold nf-sm">{num(matches.length)} {matches.length === 1 ? "person matches" : "people match"} “{query.trim()}”</span><small>Highlighted in the tree · pick a result to jump there</small></span>
              <button type="button" className={s.matchClear} onClick={() => setQuery("")}>Clear</button>
            </div>
          )}
        </div>

        <div className={s.foot}>
          <span>Drag the canvas to pan · showing {num(visibleCount)} of {num(roll.count)} in this branch</span>
          <span className={s.footStats}>
            <span><b>{num(roll.count)}</b>in branch</span>
            <span><b>{num(roll.active)}</b>active</span>
            <span><b>{num(roll.volume)}</b>PV-Q</span>
          </span>
        </div>
      </div>

      {panel}
      <Toast toast={toast} onClose={closeToast} />
    </main>
  );
}

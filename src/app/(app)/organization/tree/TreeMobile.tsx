"use client";
import { useMemo, useState } from "react";
import { ArrowLeft, CaretRight, Plus, CrosshairSimple, ArrowsHorizontal, GitFork } from "@phosphor-icons/react";
import { Avatar, Badge, Card } from "@/components/ui";
import { ACTIVE_PVQ } from "@/lib/data/compplan";
import { cx, num, initials } from "@/lib/format";
import type { TreeNode, Rollup } from "./nodes";
import { ancestorsOf, statusOf, RankPill, type ById, type ToastMsg } from "./treeShared";
import s from "./tree.module.css";

/* Mobile geometry — from the phone mockup: one coordinate pass gives both boxes and elbows. */
const NW = 84, NH = 78, HG = 8, VG = 46;

interface Props {
  focus: TreeNode;
  meId: string;
  byId: ById;
  rollups: Record<string, Rollup>;
  query: string;
  onFocus: (id: string) => void;
  onSelect: (id: string) => void;
  notify: (t: ToastMsg) => void;
}

interface MNode { key: string; node: TreeNode | null; x: number; y: number; depth: number; side: "L" | "R" | "" }
interface MEdge { d: string; filled: boolean; right: boolean }

function layoutMobile(root: TreeNode, byId: ById, levels: number) {
  const bottom = 2 ** (levels - 1);
  const canvasW = bottom * NW + (bottom - 1) * HG;
  const canvasH = levels * NH + (levels - 1) * VG;
  const xy: Record<string, { x: number; y: number }> = {};
  for (let i = levels - 1; i >= 0; i--) {
    const slots = 2 ** i;
    const y = i * (NH + VG);
    for (let k = 0; k < slots; k++) {
      let x: number;
      if (i === levels - 1) x = k * (NW + HG);
      else x = (xy[`${i + 1}:${k * 2}`].x + xy[`${i + 1}:${k * 2 + 1}`].x) / 2;
      xy[`${i}:${k}`] = { x, y };
    }
  }
  // resolve a node by its bit suffix from the root
  const resolve = (suffix: string): TreeNode | null => {
    let cur: TreeNode | null = root;
    for (const b of suffix) {
      if (!cur) return null;
      const cid: string | null = b === "0" ? cur.leftChildId : cur.rightChildId;
      cur = cid ? byId[cid] ?? null : null;
    }
    return cur;
  };
  const nodes: MNode[] = [];
  const edges: MEdge[] = [];
  for (let i = 0; i < levels; i++) {
    const slots = 2 ** i;
    for (let k = 0; k < slots; k++) {
      const suffix = i === 0 ? "" : k.toString(2).padStart(i, "0");
      const parentExists = i === 0 || !!resolve(suffix.slice(0, -1));
      if (!parentExists) continue;
      const p = xy[`${i}:${k}`];
      const n = resolve(suffix);
      const side: "L" | "R" | "" = i === 0 ? "" : suffix[suffix.length - 1] === "1" ? "R" : "L";
      nodes.push({ key: `${i}:${k}`, node: n, x: p.x, y: p.y, depth: i, side });
      if (i > 0) {
        const pp = xy[`${i - 1}:${Math.floor(k / 2)}`];
        const x1 = pp.x + NW / 2, y1 = pp.y + NH, x2 = p.x + NW / 2, y2 = p.y;
        const mid = y1 + (y2 - y1) / 2;
        edges.push({ d: `M ${x1} ${y1} L ${x1} ${mid} L ${x2} ${mid} L ${x2} ${y2}`, filled: !!n, right: side === "R" });
      }
    }
  }
  return { nodes, edges, canvasW, canvasH };
}

export function TreeMobile({ focus, meId, byId, rollups, query, onFocus, onSelect, notify }: Props) {
  const [levels, setLevels] = useState(3);
  const [picked, setPicked] = useState<string | null>(null);
  const lay = useMemo(() => layoutMobile(focus, byId, levels), [focus, byId, levels]);
  const roll = rollups[focus.id];
  const ups = ancestorsOf(focus.id, byId);
  const q = query.trim().toLowerCase();
  const L = focus.leftChildId ? byId[focus.leftChildId] : null;
  const R = focus.rightChildId ? byId[focus.rightChildId] : null;
  const lc = L ? rollups[L.id].count : 0, rc = R ? rollups[R.id].count : 0;
  const legMax = Math.max(lc, rc) || 1;
  const pickedNode = picked ? byId[picked] : null;
  const first = (n: TreeNode) => n.name.split(" ")[0];

  const ringFor = (n: TreeNode, sel: boolean) => sel ? "var(--nf-brand-500)" : q && (n.name.toLowerCase().includes(q) || n.id.toLowerCase().includes(q)) ? "var(--nf-yellow-500)" : n.cancelled ? "var(--nf-border-danger)" : n.active ? "var(--nf-border-success)" : "var(--nf-neutral-200)";
  const pvColor = (n: TreeNode) => n.cancelled ? "var(--nf-red-700)" : n.active ? "var(--nf-green-700)" : "var(--nf-orange-700)";

  return (
    <div className="nf-col" style={{ gap: 16 }}>
      <div className={cx(s.mRail, s.mCrumbs)}>
        {ups.length > 0 && <>
          <button type="button" className={s.mUp} onClick={() => onFocus(ups[ups.length - 1].id)}><ArrowLeft size={17} />Up</button>
          <span style={{ width: 1, height: 18, background: "var(--nf-neutral-200)", margin: "0 4px", flexShrink: 0 }} />
        </>}
        {[...ups, focus].map((n, i, arr) => (
          <button key={n.id} type="button" className={cx(s.mCrumb, i === arr.length - 1 && s.isLast)} onClick={() => onFocus(n.id)}>
            {n.id === meId ? "You" : `${first(n)}${n.side ? ` ${n.side}` : ""}`}
            {i < arr.length - 1 && <CaretRight size={12} color="var(--nf-neutral-300)" />}
          </button>
        ))}
      </div>

      <div className="nf-hero" style={{ padding: "12px 14px" }}>
        <div className={s.mHero}>
          <span className={s.mHeroAvatar}>{initials(focus.name)}</span>
          <div style={{ display: "flex", flexDirection: "column", gap: 2, flex: "1 1 auto", minWidth: 0 }}>
            <span className={s.mHeroName}>{focus.name}</span>
            <span className={s.mHeroSub}>{focus.id} · {num(roll.count - 1)} below · {num(roll.active)} active</span>
          </div>
          <button type="button" className={s.mHeroBtn} onClick={() => onSelect(focus.id)}>Details</button>
        </div>
      </div>

      <div className="nf-col" style={{ gap: 10 }}>
        <div className="nf-row is-between">
          <span className="nf-row-title">Placement tree</span>
          <div className="nf-pills">{[3, 4, 5].map((lv) => <button key={lv} type="button" className={cx("nf-pill", levels === lv && "is-active")} onClick={() => setLevels(lv)}>{lv} levels</button>)}</div>
        </div>
        <div className={cx(s.mTreeCard, s.mRail)}>
          <div className={s.mCanvas} style={{ width: lay.canvasW, height: lay.canvasH }}>
            <svg viewBox={`0 0 ${lay.canvasW} ${lay.canvasH}`} className={s.svg} style={{ width: lay.canvasW, height: lay.canvasH }} aria-hidden="true">
              {lay.edges.map((e, i) => <path key={i} d={e.d} fill="none" stroke={e.filled ? (e.right ? "var(--nf-chart-series-2)" : "var(--nf-chart-series-1)") : "var(--nf-neutral-300)"} strokeWidth={e.filled ? 1.75 : 1.25} strokeLinecap="round" strokeDasharray={e.filled ? undefined : "3 3"} />)}
            </svg>
            {lay.nodes.map((m) => {
              if (!m.node) {
                return (
                  <div key={m.key} className={s.mNode} style={{ left: m.x, top: m.y, width: NW, height: NH }}>
                    <button type="button" className={s.mOpen} onClick={() => notify({ title: "Open position", body: `Anyone you enroll here builds the ${m.side === "L" ? "left" : "right"} leg.` })}><Plus size={15} /><span>Open</span></button>
                  </div>
                );
              }
              const n = m.node;
              const sel = picked === n.id;
              const hidden = m.depth === levels - 1 ? rollups[n.id].count - 1 : 0;
              return (
                <div key={m.key} className={s.mNode} style={{ left: m.x, top: m.y, width: NW, height: NH }}>
                  <button type="button" className={cx(s.mCard, sel && s.isSel)} style={{ ["--ring" as string]: ringFor(n, sel) }} onClick={() => setPicked(n.id)}>
                    <Avatar name={n.name} size={32} />
                    <span className={cx(s.mFirst, n.cancelled && s.isCancelled)}>{first(n)}</span>
                    <span className={s.mPv} style={{ color: pvColor(n) }}>{num(n.pvq)} PV-Q</span>
                    {hidden > 0 && <span className={s.mMore}>+{num(hidden)}</span>}
                    {n.side && m.depth > 0 && <span className={s.mSide} style={n.side === "R" ? { background: "var(--nf-secondary-50)", color: "var(--nf-secondary-600)" } : { background: "var(--nf-bg-info-surface)", color: "var(--nf-text-brand)" }}>{n.side}</span>}
                  </button>
                </div>
              );
            })}
          </div>
        </div>
        <div className={s.mLegend}>
          <span><i style={{ background: "var(--nf-chart-series-1)" }} />Left leg</span>
          <span><i style={{ background: "var(--nf-chart-series-2)" }} />Right leg</span>
          <span><b style={{ boxShadow: "inset 0 0 0 1.5px var(--nf-border-success)" }} />Active</span>
          <span><b style={{ boxShadow: "inset 0 0 0 1.5px var(--nf-border-danger)" }} />Cancelled</span>
        </div>
        {lay.canvasW > 398 && <span className="nf-row-meta nf-row" style={{ gap: 5 }}><ArrowsHorizontal size={13} />Swipe the tree sideways to see the whole level.</span>}
        {pickedNode && (
          <div className={s.mPicked}>
            <Avatar name={pickedNode.name} size={32} />
            <span style={{ display: "flex", flexDirection: "column", gap: 1, flex: "1 1 auto", minWidth: 0 }}>
              <span className="nf-row-title" style={{ fontSize: 13, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{pickedNode.name}</span>
              <span className="nf-row-meta" style={{ fontSize: 11 }}>{pickedNode.id} · {num(rollups[pickedNode.id].count - 1)} below</span>
            </span>
            <button type="button" className={s.mPickedBtn} onClick={() => { setPicked(null); onFocus(pickedNode.id); }}><CrosshairSimple size={15} />Center</button>
            <button type="button" className={cx(s.mPickedBtn, s.isPrimary)} onClick={() => onSelect(pickedNode.id)}>Details</button>
          </div>
        )}
      </div>

      {[["Left leg", L, "var(--nf-chart-series-1)"], ["Right leg", R, "var(--nf-chart-series-2)"]].map(([title, child, color]) => {
        const c = child as TreeNode | null;
        const cr = c ? rollups[c.id] : null;
        return (
          <div key={title as string} className={s.mBranch}>
            <div className={s.mBranchHead}>
              <span className="nf-row" style={{ gap: 6 }}><span className={s.dot} style={{ background: color as string, marginRight: 0 }} />{title as string}</span>
              <Badge tone={c ? "neutral" : "warning"}>{c ? `${num(cr!.count)} ${cr!.count === 1 ? "person" : "people"}` : "Open position"}</Badge>
            </div>
            {c ? (
              <div className={s.mPerson} style={{ ["--ring" as string]: ringFor(c, false) }}>
                <div className={s.mPersonTop}>
                  <Avatar name={c.name} size={40} />
                  <span style={{ display: "flex", flexDirection: "column", gap: 2, flex: "1 1 auto", minWidth: 0 }}>
                    <span className="nf-row-title" style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{c.name}</span>
                    <span className="nf-row-meta">{c.id} · {c.side === "L" ? "left" : "right"} leg · {num(c.pvq)} PV-Q · {num(cr!.count - 1)} below</span>
                  </span>
                </div>
                <div className="nf-row is-wrap" style={{ gap: 4 }}>
                  <RankPill idx={c.rank} full className={s.miniBadge} />
                  <Badge tone={statusOf(c).tone} dot>{statusOf(c).label}</Badge>
                  {c.newEnroll && <Badge tone="warning">New</Badge>}
                  {!c.autoship && !c.cancelled && <Badge tone="warning">No AutoShip</Badge>}
                </div>
                <div className={s.mPersonActions}>
                  <button type="button" className="nf-btn is-line is-sm" onClick={() => onFocus(c.id)}><GitFork size={14} />Their downline</button>
                  <button type="button" className="nf-btn is-primary is-sm" onClick={() => onSelect(c.id)}>Details</button>
                </div>
              </div>
            ) : (
              <button type="button" className={s.mOpenSlot} onClick={() => notify({ title: "Open position", body: `Anyone you enroll here builds your ${(title as string).toLowerCase()}.` })}>
                <Plus size={18} color="var(--nf-neutral-400)" />
                <span className="nf-row-title" style={{ fontSize: 12 }}>Open position</span>
                <span className="nf-row-meta">Anyone you enroll here builds the {(title as string).toLowerCase()}.</span>
              </button>
            )}
          </div>
        );
      })}

      <Card title="Leg balance" actions={lc !== rc ? <Badge tone="warning">{lc < rc ? "Left is weaker" : "Right is weaker"}</Badge> : <Badge tone="success">Even</Badge>}>
        {[["Left leg", lc, focus.legQV.left, "var(--nf-chart-series-1)"], ["Right leg", rc, focus.legQV.right, "var(--nf-chart-series-2)"]].map(([label, c, qv, color]) => (
          <div key={label as string} className={s.legRow}>
            <div className={s.legHead} style={{ fontSize: 12 }}><span className="nf-row" style={{ gap: 6 }}><span className={s.dot} style={{ background: color as string, marginRight: 0 }} />{label as string}</span><b>{num(c as number)} people · {num(qv as number)} QV</b></div>
            <div className={s.bar} style={{ height: 8 }}><span style={{ width: `${Math.max(3, ((c as number) / legMax) * 100).toFixed(1)}%`, background: color as string }} /></div>
          </div>
        ))}
        <span className="nf-row-meta" style={{ lineHeight: 1.6 }}>
          {lc === rc ? "Both legs are even. Keep them that way — the smaller leg is what pays." : `Your ${lc < rc ? "left" : "right"} leg has ${num(Math.abs(lc - rc))} fewer people. Place new enrollments there — the weaker leg sets what you earn. Active means ${ACTIVE_PVQ} PV-Q or more.`}
        </span>
      </Card>
    </div>
  );
}

"use client";
import { useState } from "react";
import Link from "next/link";
import { X, ArrowSquareOut, ChatCircleText, Phone, User, GitFork, UsersThree, ShoppingBag, CheckCircle, Circle, ArrowElbowDownRight, Warning, Repeat, UserCircle } from "@phosphor-icons/react";
import { RANKS, ACTIVE_PVQ } from "@/lib/data/compplan";
import { Avatar, Badge } from "@/components/ui";
import { cx, num, fmtDate } from "@/lib/format";
import type { TreeNode, Rollup } from "./nodes";
import { ancestorsOf, openPositions, positionLabel, rankReq, statusOf, RankPill, type ById, type ToastMsg } from "./treeShared";
import s from "./tree.module.css";

type Tab = "snapshot" | "quals" | "ranks" | "binary" | "team";
const TABS: [Tab, string][] = [["snapshot", "Snapshot"], ["quals", "Qualifications"], ["ranks", "Rank status"], ["binary", "Binary"], ["team", "Team & AutoShip"]];

interface Props {
  node: TreeNode;
  byId: ById;
  rollups: Record<string, Rollup>;
  meId: string;
  onFocus: (id: string) => void;
  onSelect: (id: string) => void;
  onClose: () => void;
  notify: (t: ToastMsg) => void;
}

function Stat({ label, value, hint, good, flag }: { label: string; value: React.ReactNode; hint?: string | null; good?: boolean; flag?: boolean }) {
  return (
    <div className={cx(s.stat, flag && s.isFlag)}>
      <span className={s.statLabel}>{label}</span>
      <span className={cx(s.statValue, good && s.isGood, flag && s.isFlag)}>{value}</span>
      {hint && <span className={s.statHint} style={flag ? { color: "var(--nf-orange-700)" } : undefined}>{hint}</span>}
    </div>
  );
}

function Row({ label, value, kind }: { label: string; value: React.ReactNode; kind?: "good" | "warn" | "link" }) {
  return (
    <div className={s.row}>
      <span>{label}</span>
      <span className={kind === "good" ? s.good : kind === "warn" ? s.warn : undefined} style={kind === "link" ? { color: "var(--nf-text-brand)" } : undefined}>{value}</span>
    </div>
  );
}

export function TreePanel({ node, byId, rollups, meId, onFocus, onSelect, onClose, notify }: Props) {
  const [tab, setTab] = useState<Tab>("snapshot");
  const st = statusOf(node);
  const roll = rollups[node.id];
  const L = node.leftChildId ? byId[node.leftChildId] : null;
  const R = node.rightChildId ? byId[node.rightChildId] : null;
  const lRoll = L ? rollups[L.id] : null;
  const rRoll = R ? rollups[R.id] : null;
  const legMax = Math.max(lRoll?.count ?? 0, rRoll?.count ?? 0) || 1;
  const parent = node.placementId ? byId[node.placementId] : null;
  const sponsor = node.sponsorId ? byId[node.sponsorId] : null;
  const ups = ancestorsOf(node.id, byId);
  const sponsored = node.personallySponsoredIds.map((id) => byId[id]).filter(Boolean);
  const deepest = (c: TreeNode | null) => (c ? rollups[c.id].maxDepth - node.depth : 0);
  const isMe = node.id === meId;
  const profileHref = `/organization/distributors?member=${node.id}`;

  return (
    <div className="nf-scrim" style={{ justifyContent: "flex-end", padding: 0 }} onClick={onClose}>
      <aside className="nf-drawer" style={{ width: 680 }} onClick={(e) => e.stopPropagation()} role="dialog" aria-label={node.name}>
        <div className={s.panelHead}>
          <div style={{ display: "flex", alignItems: "flex-start", gap: 14 }}>
            <Avatar name={node.name} size={48} />
            <div style={{ display: "flex", flexDirection: "column", gap: 6, flex: "1 1 auto", minWidth: 0 }}>
              <div className="nf-row is-wrap" style={{ gap: 10 }}>
                <span style={{ fontWeight: 600, fontSize: 20, lineHeight: 1.3 }}>{node.name}</span>
                <span className="nf-row-meta nf-tabular">#{node.id}</span>
              </div>
              <div className="nf-row is-wrap" style={{ gap: 6 }}>
                <RankPill idx={node.rank} full className={s.miniBadge} />
                <Badge tone={st.tone} dot>{st.label}</Badge>
                {node.autoship && <Badge tone="brand"><Repeat size={12} />AutoShip</Badge>}
                <Badge>{positionLabel(node, meId)}</Badge>
              </div>
            </div>
            <button type="button" className="nf-btn is-text is-icon" onClick={onClose} aria-label="Close"><X size={20} /></button>
          </div>

          <div className={s.panelActions}>
            {!isMe && <button type="button" className="nf-btn is-primary" style={{ height: 36 }} onClick={() => { onFocus(node.id); onClose(); }}><ArrowSquareOut size={16} />View tree from here</button>}
            <Link href={profileHref} className="nf-btn is-line" style={{ height: 36 }}><UserCircle size={16} />Open profile</Link>
            {!isMe && <>
              <button type="button" className="nf-btn is-line" style={{ height: 36 }} onClick={() => notify({ title: "Message drafted", body: `A message to ${node.name.split(" ")[0]} is ready in your outbox. Sending needs the live messaging service.` })}><ChatCircleText size={16} />Message</button>
              <button type="button" className="nf-btn is-line" style={{ height: 36 }} onClick={() => notify({ title: "Phone number copied", body: `${node.name} · ${node.phone}` })}><Phone size={16} />Call</button>
            </>}
          </div>

          <div className={s.panelTabs} role="tablist">
            {TABS.map(([id, label]) => <button key={id} type="button" role="tab" aria-selected={tab === id} className={cx(s.panelTab, tab === id && s.isOn)} onClick={() => setTab(id)}>{label}</button>)}
          </div>
        </div>

        <div className={s.panelBody}>
          {tab === "snapshot" && (
            <>
              {node.cancelled && (
                <div className="nf-alert is-warning"><Warning size={20} color="var(--nf-text-warning)" /><div><div className="nf-alert-title">Cancelled</div><div className="nf-alert-body">{node.name.split(" ")[0]} has cancelled, so no volume counts and every figure below reads zero.</div></div></div>
              )}
              {!node.cancelled && node.pvq === 0 && (
                <div className="nf-alert is-warning"><Warning size={20} color="var(--nf-text-warning)" /><div><div className="nf-alert-title">Nothing moved this qualification period</div><div className="nf-alert-body">{node.name.split(" ")[0]} has no qualifying volume in the rolling five weeks, so they are not active for commissions. A {ACTIVE_PVQ} PV-Q order fixes it.</div></div></div>
              )}
              <div className="nf-col" style={{ gap: 10 }}>
                <div className={s.groupTitle}><User size={16} color="var(--nf-text-brand)" />Their own selling <small>decides whether they qualify at all</small></div>
                <div className={s.grid2}>
                  <Stat label="Active for commissions" value={node.cancelled ? "Cancelled" : node.active ? "Yes" : "No"} good={node.active} flag={!node.active} hint={node.active ? `Past the ${ACTIVE_PVQ} PV-Q gate` : node.cancelled ? null : `Needs ${num(Math.max(0, ACTIVE_PVQ - node.pvq))} more PV-Q`} />
                  <Stat label="Personal Qualifying Volume (PV-Q)" value={num(node.pvq)} flag={node.pvq < ACTIVE_PVQ} hint={node.pvq < ACTIVE_PVQ ? `Below the ${ACTIVE_PVQ} threshold` : "Rolling five weeks"} />
                  <Stat label="Customer Qualifying Volume (CV-Q)" value={num(node.cvq)} />
                  <Stat label="PV-Q + CV-Q" value={num(node.pvq + node.cvq)} hint="What counts toward their own activity" />
                </div>
              </div>
              <div className="nf-col" style={{ gap: 10 }}>
                <div className={s.groupTitle}><GitFork size={16} color="var(--nf-text-brand)" />Rolling five-week legs <small>sets their rank — the smaller number counts</small></div>
                <div className={s.grid2}>
                  <Stat label="Left leg (LV-Q)" value={num(node.legQV.left)} />
                  <Stat label="Right leg (RV-Q)" value={num(node.legQV.right)} />
                  <Stat label="Weaker leg (WKL-Q)" value={num(node.wklq)} hint={node.legQV.left === node.legQV.right ? "Both legs are even" : `${node.legQV.left < node.legQV.right ? "Left" : "Right"} is the weaker leg`} />
                  <Stat label="Binary qualified" value={node.binaryQualified ? "Yes" : "No"} good={node.binaryQualified} flag={!node.binaryQualified} hint="One active personally sponsored on each leg" />
                </div>
              </div>
              <div className="nf-col" style={{ gap: 10 }}>
                <div className={s.groupTitle}><UsersThree size={16} color="var(--nf-text-brand)" />Their front line and depth <small>people they personally sponsored</small></div>
                <div className={s.grid2}>
                  <Stat label="Personally sponsored active in left leg" value={num(node.psActiveLeft)} />
                  <Stat label="Personally sponsored active in right leg" value={num(node.psActiveRight)} />
                  <Stat label="Total personally sponsored active" value={num(node.psActive)} hint={`${num(node.personallySponsoredCount)} sponsored in total`} />
                  <Stat label="Deepest level below" value={`L ${num(deepest(L))} · R ${num(deepest(R))}`} />
                </div>
              </div>
              <div className="nf-col" style={{ gap: 10 }}>
                <div className={s.groupTitle}><ShoppingBag size={16} color="var(--nf-text-brand)" />Customers and orders</div>
                <div className={s.grid2}>
                  <Stat label="Personal customers" value={num(node.customers)} />
                  <Stat label="Orders placed" value={num(node.orderCount)} hint={node.lastOrderDate ? `Last order ${fmtDate(node.lastOrderDate)}` : "No orders yet"} />
                  <Stat label="People below them" value={num(roll.count - 1)} hint={`${num(roll.active - (node.active ? 1 : 0))} active`} />
                  <Stat label="Branch PV-Q" value={num(roll.volume)} />
                </div>
              </div>
            </>
          )}

          {tab === "quals" && (
            <>
              <div className="nf-col" style={{ gap: 10 }}>
                <span className={s.groupTitle}>General qualifications</span>
                <div className={s.rows}>
                  <Row label="Name" value={<Link href={profileHref}>{node.name}</Link>} kind="link" />
                  <Row label="Sponsor" value={sponsor ? <button type="button" className={s.uplineBtn} style={{ fontSize: 12 }} onClick={() => onSelect(sponsor.id)}>{sponsor.name}</button> : "New U Life Corporate"} kind="link" />
                  <Row label="Lifetime rank" value={RANKS[node.lifetimeRank].name} />
                  <Row label="Paid-as rank" value={RANKS[node.rank].name} />
                  <Row label="PV-Q" value={num(node.pvq)} kind={node.pvq >= ACTIVE_PVQ ? "good" : "warn"} />
                  <Row label="CV-Q" value={num(node.cvq)} />
                  <Row label="PS active" value={num(node.psActive)} />
                  <Row label="Binary qualified" value={node.binaryQualified ? "Yes" : "No"} kind={node.binaryQualified ? "good" : "warn"} />
                  <Row label="LV-Q" value={num(node.legQV.left)} />
                  <Row label="RV-Q" value={num(node.legQV.right)} />
                  <Row label="WKL-Q" value={num(node.wklq)} />
                </div>
              </div>
              <div className="nf-col" style={{ gap: 10 }}>
                <span className={s.groupTitle}>Additional information</span>
                <div className={s.rows}>
                  <Row label="Placement" value={parent ? <button type="button" className={s.uplineBtn} style={{ fontSize: 12 }} onClick={() => onSelect(parent.id)}>{parent.name} ({parent.id}-{node.side})</button> : "—"} kind="link" />
                  <Row label="Sponsor" value={sponsor ? sponsor.name : "New U Life Corporate"} />
                  <Row label="Join date" value={fmtDate(node.joinDate)} />
                  <Row label="Distributor ID" value={node.id} />
                  <Row label="Position" value={positionLabel(node, meId)} />
                  <Row label="Sponsorship level" value={isMe ? "You" : `Level ${node.level}`} />
                  <Row label="Market" value={node.market} />
                </div>
              </div>
            </>
          )}

          {tab === "ranks" && (
            <div className="nf-col" style={{ gap: 8 }}>
              <span className={s.groupTitle}>Rank ladder — where they actually are</span>
              {RANKS.map((r, i) => {
                const held = node.rank >= i;
                const cur = node.rank === i;
                const lifetime = !held && node.lifetimeRank >= i;
                return (
                  <div key={r.idx} className={cx(s.ladderRow, cur && s.isCur)}>
                    {held ? <CheckCircle size={18} weight="fill" color="var(--nf-text-success)" /> : <Circle size={18} color="var(--nf-neutral-300)" />}
                    <span style={{ display: "flex", flexDirection: "column", gap: 1, flex: "1 1 auto", minWidth: 0 }}>
                      <span className={cx(s.ladderName, !held && s.isOff)} style={cur ? { fontWeight: 600 } : undefined}>{r.name}</span>
                      <span className={s.ladderReq}>{rankReq(i)}</span>
                    </span>
                    <span className={cx(s.miniBadge, cur ? s.tBrand : held ? s.tSuccess : lifetime ? s.tNeutral : s.tNeutral)}>{cur ? "Paid as" : held ? "Yes" : lifetime ? "Lifetime" : "No"}</span>
                  </div>
                );
              })}
            </div>
          )}

          {tab === "binary" && (
            <>
              <div className={s.grid2}>
                <Stat label="Left leg downline" value={num(lRoll?.count ?? 0)} hint={`${num(lRoll?.active ?? 0)} active`} />
                <Stat label="Right leg downline" value={num(rRoll?.count ?? 0)} hint={`${num(rRoll?.active ?? 0)} active`} />
                <Stat label="Left leg PV-Q in branch" value={num(lRoll?.volume ?? 0)} />
                <Stat label="Right leg PV-Q in branch" value={num(rRoll?.volume ?? 0)} />
                <Stat label="Total below them" value={num(roll.count - 1)} />
                <Stat label="Open positions directly below" value={num(openPositions(node))} />
              </div>
              <div className="nf-col" style={{ gap: 10 }}>
                <span className={s.groupTitle}>Their leg balance</span>
                {[["Their left leg", lRoll, node.legQV.left, "var(--nf-chart-series-1)"], ["Their right leg", rRoll, node.legQV.right, "var(--nf-chart-series-3)"]].map(([label, rl, qv, color]) => {
                  const r = rl as Rollup | null;
                  return (
                    <div key={label as string} className={s.legRow}>
                      <div className={s.legHead} style={{ fontWeight: 500, fontSize: 12 }}><span>{label as string}</span><b>{num(r?.count ?? 0)} people · {num(qv as number)} QV</b></div>
                      <div className={s.bar}><span style={{ width: `${Math.max(3, ((r?.count ?? 0) / legMax) * 100).toFixed(1)}%`, background: color as string }} /></div>
                    </div>
                  );
                })}
              </div>
              <div className={s.upline}>
                <span className="nf-semibold nf-sm">Upline path</span>
                {ups.length === 0 && <span className="nf-row-meta">Top of your tree.</span>}
                {ups.map((u) => <button key={u.id} type="button" className={s.uplineBtn} onClick={() => onSelect(u.id)}><ArrowElbowDownRight size={12} color="var(--nf-neutral-300)" />{u.name}{u.id === meId ? " (you)" : ""}</button>)}
              </div>
            </>
          )}

          {tab === "team" && (
            <>
              <div className="nf-col" style={{ gap: 10 }}>
                <div className="nf-row is-between"><span className={s.groupTitle}>Personally sponsored</span><span className="nf-row-meta">{sponsored.length} on their front line</span></div>
                {sponsored.length > 0 ? (
                  <div className={s.rows}>
                    <div className={s.psHead}><span>Name</span><span>Rank</span><span className={s.num}>PV-Q</span><span className={s.num}>CV-Q</span></div>
                    {sponsored.map((p) => (
                      <div key={p.id} className={s.psRow}>
                        <span className={s.psName}><Avatar name={p.name} size={24} /><span style={{ display: "flex", flexDirection: "column", minWidth: 0 }}><Link href={`/organization/distributors?member=${p.id}`}>{p.name}</Link><span className="nf-row-meta" style={{ fontSize: 10 }}>{p.id} · {p.side === "L" ? "left" : "right"} leg</span></span></span>
                        <span style={{ color: "var(--nf-text-contrast)" }}>{RANKS[p.rank].abbr}</span>
                        <span className={s.num}>{num(p.pvq)}</span>
                        <span className={s.num} style={{ fontWeight: 400, color: "var(--nf-text-contrast)" }}>{num(p.cvq)}</span>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className={s.note}><b>They have not sponsored anyone yet</b><span>One active person on each leg makes them Promoter.</span></div>
                )}
              </div>
              <div className="nf-col" style={{ gap: 10 }}>
                <span className={s.groupTitle}>Subscription (AutoShip) profile</span>
                {node.autoshipStatus ? (
                  <div className={s.rows}>
                    <div className={s.psHead} style={{ gridTemplateColumns: "minmax(0,1fr) 110px 96px" }}><span>Status</span><span>Next run</span><span className={s.num}>Volume</span></div>
                    <div className={s.psRow} style={{ gridTemplateColumns: "minmax(0,1fr) 110px 96px" }}>
                      <span><Badge tone={node.autoshipStatus === "Active" ? "success" : node.autoshipStatus === "Paused" ? "warning" : node.autoshipStatus === "Payment failed" ? "danger" : "neutral"} dot>{node.autoshipStatus}</Badge></span>
                      <span style={{ fontWeight: 500 }}>{node.autoshipNext ? fmtDate(node.autoshipNext) : "—"}</span>
                      <span className={s.num}>{num(node.autoshipQV)} QV</span>
                    </div>
                  </div>
                ) : (
                  <div className="nf-alert is-warning"><Warning size={20} color="var(--nf-text-warning)" /><div className="nf-alert-body">No AutoShip profile. Without one they have to remember to order every month to stay active.</div></div>
                )}
              </div>
            </>
          )}
        </div>
      </aside>
    </div>
  );
}

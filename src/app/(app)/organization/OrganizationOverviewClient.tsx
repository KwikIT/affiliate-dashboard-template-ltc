"use client";
import { useMemo, useState } from "react";
import Link from "next/link";
import { UsersThree, CheckCircle, Trophy, Repeat, Sparkle, ShoppingBagOpen, TreeStructure, Cube, UsersFour, Funnel, Medal, X, Warning, CaretRight } from "@phosphor-icons/react";
import { PageHead, Card, Metric, Badge, RankBadge, Avatar, StatusBadge, Empty } from "@/components/ui";
import { RANKS, ACTIVE_PVQ } from "@/lib/data/compplan";
import { cx, num, pct, money, fmtDate } from "@/lib/format";
import s from "./overview.module.css";

import { PERIODS, LEGS, TREES, MARKETS, keyOf, type OrgSummaryRow, type PersonRow } from "./orgFilters";

interface Props {
  me: { name: string; first: string; rank: string; lvq: number; rvq: number; wklq: number };
  today: string;
  summaries: Record<string, OrgSummaryRow>;
  risk: Record<string, string[]>;
  people: PersonRow[];
}

const SERIES = Array.from({ length: 8 }, (_, i) => `var(--nf-chart-series-${i + 1})`);
const periodLabel = (d: number) => (d === 7 ? "Last 7 days" : d === 30 ? "Last 30 days" : d === 90 ? "Last 90 days" : "Last 12 months");

export function OrganizationOverviewClient({ me, today, summaries, risk, people }: Props) {
  void today;
  const [days, setDays] = useState<number>(30);
  const [leg, setLeg] = useState<(typeof LEGS)[number]>("both");
  const [tree, setTree] = useState<(typeof TREES)[number]>("binary");
  const [market, setMarket] = useState<string>("All");
  const [drill, setDrill] = useState<{ title: string; sub: string; ids: string[] } | null>(null);
  const [showAllRisk, setShowAllRisk] = useState(false);

  const sm = summaries[keyOf(days, leg, tree, market)];
  const riskIds = risk[keyOf(0, leg, tree, market)] ?? [];
  const byId = useMemo(() => Object.fromEntries(people.map((p) => [p.id, p])), [people]);
  const inScope = useMemo(() => people.filter((p) => (leg === "both" || p.leg === leg) && (tree === "binary" || p.personal) && (market === "All" || p.market === market)), [people, leg, tree, market]);
  const maxRank = Math.max(1, ...sm.byRank);
  const mixMax = Math.max(1, ...sm.mix.map((m) => m.qv));
  const riskRows = riskIds.map((id) => byId[id]).filter(Boolean);
  const visibleRisk = showAllRisk ? riskRows : riskRows.slice(0, 10);
  const scopeLabel = `${tree === "personal" ? "personally sponsored" : "full binary"}${leg === "both" ? "" : ` · ${leg} leg`}${market === "All" ? "" : ` · ${market}`}`;

  const openRank = (idx: number) => {
    const ids = inScope.filter((p) => p.rank === idx).sort((a, b) => b.pvq - a.pvq).map((p) => p.id);
    setDrill({ title: RANKS[idx].name, sub: `${num(ids.length)} ${ids.length === 1 ? "person" : "people"} paid as ${RANKS[idx].name} · ${scopeLabel}`, ids });
  };
  const openList = (title: string, filter: (p: PersonRow) => boolean) => {
    const ids = inScope.filter(filter).sort((a, b) => b.pvq - a.pvq).map((p) => p.id);
    setDrill({ title, sub: `${num(ids.length)} ${ids.length === 1 ? "person" : "people"} · ${scopeLabel}`, ids });
  };

  // Rank spread as an inline SVG column chart (one column per rank that has anyone in it).
  const rankCols = RANKS.map((r, i) => ({ r, c: sm.byRank[i] })).filter((x) => x.c > 0);
  const chartW = 560, chartH = 160, padL = 32, padB = 28, colGap = 8;
  const colW = rankCols.length ? (chartW - padL - colGap * (rankCols.length - 1)) / rankCols.length : 0;
  const yTicks = 4;

  return (
    <main className="nf-main">
      <PageHead
        title="Your organization"
        sub={`${me.name} · ${me.rank} · weaker leg ${num(me.wklq)} WKL-Q. Filters below change every figure on this page.`}
        actions={<><Link href="/organization/tree" className="nf-btn is-primary"><TreeStructure size={20} />Downline Tree</Link><Link href="/organization/explorer" className="nf-btn is-line"><Cube size={20} />3D explorer</Link></>}
      />

      <div className={s.filters}>
        <div className={s.seg} role="group" aria-label="Period">{PERIODS.map((d) => <button key={d} type="button" className={cx(s.segBtn, days === d && s.isOn)} onClick={() => setDays(d)}>{d === 365 ? "12 months" : `${d} days`}</button>)}</div>
        <div className={s.seg} role="group" aria-label="Leg">{LEGS.map((l) => <button key={l} type="button" className={cx(s.segBtn, leg === l && s.isOn)} onClick={() => setLeg(l)}>{l === "both" ? "Both legs" : l === "left" ? "Left leg" : "Right leg"}</button>)}</div>
        <div className={s.seg} role="group" aria-label="Tree">{TREES.map((t) => <button key={t} type="button" className={cx(s.segBtn, tree === t && s.isOn)} onClick={() => setTree(t)}>{t === "personal" ? "Personally sponsored" : "Full binary"}</button>)}</div>
        <label className={s.label}>Market
          <select className="nf-input is-sm" value={market} onChange={(e) => setMarket(e.target.value)} aria-label="Market">{MARKETS.map((m) => <option key={m} value={m}>{m === "All" ? "All markets" : m}</option>)}</select>
        </label>
      </div>

      <div className="nf-grid-4">
        <Metric label="People in scope" value={num(sm.total)} icon={<UsersThree size={20} />} sub={<button type="button" className="nf-btn is-text is-sm" style={{ height: 24, padding: 0 }} onClick={() => openList("Everyone in scope", () => true)}>View list</button>} delta={`${num(sm.totalLeft)} left · ${num(sm.totalRight)} right`} />
        <Metric label={`Active (${ACTIVE_PVQ}+ PV-Q)`} value={num(sm.active)} icon={<CheckCircle size={20} />} delta={`${num(sm.activeLeft)} left · ${num(sm.activeRight)} right`} deltaTone={sm.active > 0 ? "up" : "flat"} sub={<button type="button" className="nf-btn is-text is-sm" style={{ height: 24, padding: 0 }} onClick={() => openList("Active for commissions", (p) => p.active)}>View list</button>} />
        <Metric label="Unique earners" value={num(sm.earners)} icon={<Trophy size={20} />} delta={sm.total ? `${pct(sm.earners / sm.total)} of scope earned this week` : "—"} />
        <Metric label="On subscription" value={num(sm.onSubscription)} icon={<Repeat size={20} />} delta={`${num(sm.notOnSubscription)} not on AutoShip`} deltaTone={sm.notOnSubscription > sm.onSubscription ? "down" : "flat"} sub={<button type="button" className="nf-btn is-text is-sm" style={{ height: 24, padding: 0 }} onClick={() => openList("Not on an active AutoShip", (p) => p.autoship !== "Active")}>Who is not</button>} />
      </div>
      <div className="nf-grid-4">
        <Metric label={`New · ${periodLabel(days).toLowerCase()}`} value={num(sm.newReps)} icon={<Sparkle size={20} />} sub={<button type="button" className="nf-btn is-text is-sm" style={{ height: 24, padding: 0 }} onClick={() => openList(`Joined in the ${periodLabel(days).toLowerCase()}`, (p) => (new Date(today + "T12:00:00Z").getTime() - new Date(p.joinDate + "T12:00:00Z").getTime()) / 86400000 <= days)}>View list</button>} />
        <Metric label="Orders in period" value={num(sm.orders)} icon={<ShoppingBagOpen size={20} />} delta="Distributors and their customers" />
        <Metric label="Volume in period" value={`${num(sm.orderVolume)} QV`} icon={<ShoppingBagOpen size={20} />} />
        <Metric label="Sales in period" value={money(sm.orderSales)} icon={<ShoppingBagOpen size={20} />} />
      </div>

      <div className="nf-grid-2">
        <Card title="Rank spread" sub={<>Paid-as rank this week · {scopeLabel}. Click a rank for the people.</>}>
          <svg viewBox={`0 0 ${chartW} ${chartH + padB}`} width="100%" role="img" aria-label="People per paid-as rank" style={{ display: "block", maxHeight: 220 }}>
            {Array.from({ length: yTicks + 1 }, (_, i) => {
              const y = chartH - (chartH / yTicks) * i;
              return <g key={i}><line x1={padL} x2={chartW} y1={y} y2={y} stroke="var(--nf-chart-gridline)" strokeWidth={1} /><text x={padL - 6} y={y + 4} textAnchor="end" style={{ fontSize: 10, fill: "var(--nf-text-contrast)", fontFamily: "inherit" }}>{num(Math.round((maxRank / yTicks) * i))}</text></g>;
            })}
            {rankCols.map(({ r, c }, i) => {
              const h = (c / maxRank) * (chartH - 8), x = padL + i * (colW + colGap);
              return <g key={r.idx} style={{ cursor: "pointer" }} onClick={() => openRank(r.idx)}><rect x={x} y={chartH - h} width={colW} height={h} rx={4} fill={SERIES[Math.min(7, Math.floor(r.idx / 2))]} /><text x={x + colW / 2} y={chartH - h - 4} textAnchor="middle" style={{ fontSize: 10, fontWeight: 600, fill: "var(--nf-text-subtle)", fontFamily: "inherit" }}>{num(c)}</text><text x={x + colW / 2} y={chartH + 16} textAnchor="middle" style={{ fontSize: 10, fill: "var(--nf-text-contrast)", fontFamily: "inherit" }}>{r.abbr}</text></g>;
            })}
          </svg>
          <div className="nf-col" style={{ gap: 2 }}>
            {RANKS.map((r, i) => (
              <button key={r.idx} type="button" className={cx(s.rankRow, drill?.title === r.name && s.isOn)} onClick={() => openRank(r.idx)} disabled={sm.byRank[i] === 0} style={sm.byRank[i] === 0 ? { opacity: 0.5, cursor: "default" } : undefined}>
                <span className={s.rankName}><RankBadge idx={r.idx} /></span>
                <span className={s.rankCount}>{num(sm.byRank[i])}</span>
                <span className={s.rankBar}><span style={{ width: `${sm.byRank[i] ? Math.max(2, (sm.byRank[i] / maxRank) * 100) : 0}%`, background: SERIES[Math.min(7, Math.floor(r.idx / 2))] }} /></span>
              </button>
            ))}
          </div>
        </Card>

        <Card title="What your team buys" sub={<>Product families by QV · {periodLabel(days).toLowerCase()} · {scopeLabel}</>}>
          {sm.mix.length === 0 ? <Empty title="No orders in this period" body="Widen the period or the scope to see the product mix." /> : (
            <>
              <svg viewBox="0 0 560 28" width="100%" role="img" aria-label="Share of QV by product family" style={{ display: "block" }}>
                {sm.mix.reduce<{ x: number; els: React.ReactNode[] }>((acc, m, i) => { const w = m.share * 560; acc.els.push(<rect key={m.family} x={acc.x} y={0} width={Math.max(0, w - 2)} height={28} rx={4} fill={SERIES[i % 8]}><title>{`${m.family} · ${pct(m.share)}`}</title></rect>); acc.x += w; return acc; }, { x: 0, els: [] }).els}
              </svg>
              <div className="nf-col" style={{ gap: 0 }}>
                {sm.mix.map((m, i) => (
                  <div key={m.family} className={s.mixRow}>
                    <span className={s.mixName}><i style={{ background: SERIES[i % 8] }} /><span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{m.family}</span><span className={s.rankBar} style={{ flex: "1 1 auto", height: 6, minWidth: 40 }}><span style={{ width: `${(m.qv / mixMax) * 100}%`, background: SERIES[i % 8] }} /></span></span>
                    <span className={s.mixNum}>{num(m.qv)} QV</span>
                    <span className={s.mixPct}>{pct(m.share)}</span>
                  </div>
                ))}
                <div className={s.mixRow} style={{ borderTop: "var(--nf-divider-solid)", marginTop: 4, paddingTop: 4 }}><span className={s.mixName}>Total</span><span className={s.mixNum}>{num(sm.mix.reduce((a, m) => a + m.qv, 0))} QV</span><span className={s.mixPct}>{money(sm.mix.reduce((a, m) => a + m.sales, 0))}</span></div>
              </div>
            </>
          )}
        </Card>
      </div>

      <Card
        title="At risk of going inactive"
        sub={<>Active today but under {num(ACTIVE_PVQ * 1.5)} PV-Q with no AutoShip of {ACTIVE_PVQ}+ QV arriving — their volume drops when the oldest week leaves the rolling window. {num(riskRows.length)} {riskRows.length === 1 ? "person" : "people"} · {scopeLabel}</>}
        actions={riskRows.length > 10 && <button type="button" className="nf-btn is-line is-sm" onClick={() => setShowAllRisk((v) => !v)}>{showAllRisk ? "Show first 10" : `Show all ${num(riskRows.length)}`}</button>}
        flush
      >
        {riskRows.length === 0 ? <Empty icon={<CheckCircle size={24} />} title="Nobody is at risk in this scope" body="Everyone active has enough PV-Q or an AutoShip that keeps them qualified." /> : (
          <div className="nf-table-wrap" style={{ boxShadow: "none", borderRadius: 0 }}>
            <table className="nf-table">
              <thead><tr><th>Name</th><th>Rank</th><th className="is-num">PV-Q</th><th>AutoShip</th><th>Last order</th><th>Position</th><th className="is-num">Customers</th></tr></thead>
              <tbody>
                {visibleRisk.map((p) => (
                  <tr key={p.id}>
                    <td><span className="nf-row" style={{ gap: 10 }}><Avatar name={p.name} size={32} /><span><Link href={`/organization/distributors?member=${p.id}`} className="nf-lead">{p.name}</Link><span className="nf-support">{p.id} · {p.market}</span></span></span></td>
                    <td><RankBadge idx={p.rank} /></td>
                    <td className="is-num"><span style={{ color: "var(--nf-text-warning)" }}>{num(p.pvq)}</span><span className="nf-support">needs {num(Math.max(0, ACTIVE_PVQ - p.pvq))} more after rollover</span></td>
                    <td>{p.autoship ? <StatusBadge status={p.autoship} /> : <Badge tone="warning" dot>None</Badge>}</td>
                    <td>{fmtDate(p.lastOrderDate)}</td>
                    <td>{p.leg === "left" ? "Left" : "Right"} leg · level {p.level}{p.personal ? " · yours" : ""}</td>
                    <td className="is-num">{num(p.customers)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <div className={s.linkGrid}>
        {[
          { href: "/organization/tree", Icon: TreeStructure, title: "Downline Tree", body: "Binary placement, level by level, with every open position." },
          { href: "/organization/explorer", Icon: Cube, title: "3D explorer", body: "Your whole organization as rings — imbalance you can see." },
          { href: "/organization/distributors", Icon: UsersFour, title: "Distributor groups", body: "Saved lists of people by rank, activity and orders." },
          { href: "/organization/segments", Icon: Funnel, title: "Groups & segments", body: "Rule-based audiences to message in one go." },
          { href: "/organization/recognition", Icon: Medal, title: "Recognition", body: "Rank advancements, first checks and personal bests." },
        ].map(({ href, Icon, title, body }) => (
          <Link key={href} href={href} className={s.linkCard}><span className="nf-icon-tile"><Icon size={20} /></span><span className={s.linkTitle}>{title}</span><span className={s.linkBody}>{body}</span><span className="nf-row nf-sm" style={{ gap: 4, color: "var(--nf-text-brand)", marginTop: "auto" }}>Open <CaretRight size={12} /></span></Link>
        ))}
      </div>

      {drill && (
        <div className="nf-scrim" style={{ justifyContent: "flex-end", padding: 0 }} onClick={() => setDrill(null)}>
          <aside className="nf-drawer" onClick={(e) => e.stopPropagation()} role="dialog" aria-label={drill.title}>
            <div className="nf-drawer-head">
              <div><h2 className="nf-card-title">{drill.title}</h2><div className="nf-row-meta" style={{ marginTop: 2 }}>{drill.sub}</div></div>
              <button type="button" className="nf-btn is-text is-icon" onClick={() => setDrill(null)} aria-label="Close"><X size={20} /></button>
            </div>
            <div className="nf-drawer-body">
              {drill.ids.length === 0 && <Empty icon={<Warning size={24} />} title="Nobody here" body="Change the leg, tree or market filter to widen the scope." />}
              <div className={s.drawerList}>
                {drill.ids.map((id) => {
                  const p = byId[id];
                  if (!p) return null;
                  return (
                    <div key={id} className={s.personRow}>
                      <Avatar name={p.name} size={40} />
                      <span className={s.personMeta}>
                        <Link href={`/organization/distributors?member=${p.id}`} className="nf-row-title">{p.name}</Link>
                        <span className="nf-row-meta">{p.id} · {RANKS[p.rank].abbr} · {p.leg} leg · level {p.level}{p.autoship === "Active" ? " · AutoShip" : ""}</span>
                      </span>
                      <span className={s.personNum}>{num(p.pvq)} PV-Q<span className="nf-support" style={{ display: "block", fontWeight: 400, color: p.active ? "var(--nf-text-success)" : "var(--nf-text-warning)" }}>{p.active ? "Active" : "Not active"}</span></span>
                    </div>
                  );
                })}
              </div>
            </div>
          </aside>
        </div>
      )}
    </main>
  );
}

"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { ArrowRight, CaretDown, CaretLeft, CaretRight, CaretUp, DownloadSimple, FilePdf, Info } from "@phosphor-icons/react";
import { PageHead, Card, Badge, StatusBadge, RankBadge, Money, Metric, Progress } from "@/components/ui";
import { money, num, pct, fmtDate, fmtRange, fmtDateShort, fmtDateTime, cx } from "@/lib/format";
import { RANKS, BONUS_TYPES, retailTier, coachingPct, matchingPcts, cycleValue, CYCLE_STRONG, CYCLE_WEAK, ACTIVE_PVQ, TEAM_COMM_PVQ_COACH, MIN_CHECK, CHECK_FEE } from "@/lib/data/compplan";
import type { WeeklyPeriod, MonthlyPeriod, WeeklyBonusKey, PeriodStatus } from "@/lib/data/types";
import { CommissionTabs, type CommissionTab } from "./CommissionTabs";
import { Note, useNote } from "./Note";
import { Pager } from "./Pager";
import { moneyKind } from "./shared";
import styles from "./commissions.module.css";

export interface SummaryTotals {
  year: string;
  ytdGross: number; ytdPayout: number; ytdPeriods: number;
  trailing4: number; trailing12: number;
  highest: number; highestId: string | null;
  lifetimeGross: number;
  monthlyYtd: number; monthlyPeriods: number;
}

export interface CommissionsClientProps {
  me: { name: string; first: string; rankName: string };
  periods: WeeklyPeriod[];           // newest first; index 0 = current open week
  monthly: MonthlyPeriod[];          // newest first
  rowsByPeriod: Record<string, Record<string, number>>;
  totals: SummaryTotals;
  lastUpdated: string;
  initialPeriod?: string;
  counts: Partial<Record<CommissionTab, number>>;
}

const WEEKLY_BONUSES = BONUS_TYPES.filter((b) => b.period === "Weekly") as ReadonlyArray<(typeof BONUS_TYPES)[number] & { key: WeeklyBonusKey }>;
const PAGE_SIZES = [10, 20, 40];

/** Plan rule for a weekly bonus, evaluated for the period's paid-as rank and volumes. Every number comes from compplan. */
function ruleFor(key: WeeklyBonusKey, p: WeeklyPeriod): string {
  const rank = p.paidAsRankIdx;
  switch (key) {
    case "retail": {
      const t = retailTier(p.cvq);
      const tier = t.max === Infinity ? `${num(t.min)}+` : `${num(t.min)} – ${num(t.max, 2)}`;
      return `${pct(t.pct)} of QV on your personally sponsored customers' orders · CV-Q tier ${tier}`;
    }
    case "firstOrder":
      return "Flat amount per product (PACK2) on each personally sponsored rep's first order";
    case "coaching": {
      const c = coachingPct(rank);
      return c ? `${pct(c)} of PACK on enrollment orders in your sponsorship downline, less what sponsors between you already earned` : "Needs Executive Promoter or above";
    }
    case "team": {
      const v = cycleValue(rank);
      if (!v) return "Needs Promoter or above";
      const needs = rank >= 5 ? ` · Coach and above need ${num(TEAM_COMM_PVQ_COACH)} PV-Q` : "";
      return `${num(p.cycles)} cycle${p.cycles === 1 ? "" : "s"} × $${v} · a cycle is ${num(CYCLE_STRONG)} BCV on the strong leg and ${num(CYCLE_WEAK)} on the weak leg${needs}`;
    }
    case "matching": {
      const m = matchingPcts(rank);
      return m.length ? `${m.map((x) => pct(x)).join(" / ")} of Team Commissions earned on sponsorship level${m.length === 1 ? " 1" : `s 1–${m.length}`}` : "Needs Coordinator or above";
    }
  }
}

function heroNote(p: WeeklyPeriod): string {
  const net = Math.round((p.gross - p.clawback) * 100) / 100;
  if (p.payout === 0 && net > 0) return `Below the ${money(MIN_CHECK)} minimum — ${money(p.balanceForward)} carries forward to the next period`;
  if (p.status === "Paid") return `Deposited ${fmtDate(p.paidDate)} · ${money(CHECK_FEE)} direct deposit fee applied`;
  if (p.status === "Committed") return `Commission run ${fmtDate(p.runDate)} · deposits two days after the run`;
  return `Projected · week closes ${fmtDate(p.end)} and runs ${fmtDate(p.runDate)}`;
}

const niceMax = (v: number) => {
  if (v <= 0) return 100;
  const p = Math.pow(10, Math.floor(Math.log10(v)));
  const f = v / p;
  return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10) * p;
};
const kTick = (t: number) => (t >= 1000 ? `$${num(t / 1000, t % 1000 ? 1 : 0)}k` : `$${num(t)}`);

function TrendChart({ points, selectedId, onSelect }: { points: { id: string; label: string; gross: number; payout: number; status: PeriodStatus }[]; selectedId: string; onSelect: (id: string) => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(720);
  useEffect(() => {
    const el = ref.current; if (!el) return;
    const ro = new ResizeObserver((entries) => { const cw = entries[0]?.contentRect.width; if (cw) setW(Math.max(280, Math.round(cw))); });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const H = 220, padL = 52, padR = 16, padT = 20, padB = 32;
  const n = points.length;
  const top = niceMax(Math.max(...points.map((p) => p.gross), 1));
  const innerW = w - padL - padR, innerH = H - padT - padB;
  const x = (i: number) => padL + (n <= 1 ? innerW / 2 : (i * innerW) / (n - 1));
  const y = (v: number) => padT + innerH * (1 - v / top);
  const line = points.map((p, i) => `${i === 0 ? "M" : "L"}${x(i).toFixed(1)},${y(p.gross).toFixed(1)}`).join(" ");
  const area = n > 1 ? `${line} L${x(n - 1).toFixed(1)},${y(0).toFixed(1)} L${x(0).toFixed(1)},${y(0).toFixed(1)} Z` : "";
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((t) => t * top);
  const slot = n > 1 ? innerW / (n - 1) : innerW;
  const everyOther = w < 600;
  return (
    <div ref={ref} style={{ width: "100%" }}>
      <svg viewBox={`0 0 ${w} ${H}`} width="100%" height={H} className={styles.chart} role="img" aria-label={`Gross commissions for the last ${n} weekly periods`}>
        <defs>
          <linearGradient id="nf-trend-area" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="var(--nf-chart-line)" stopOpacity="0.16" />
            <stop offset="100%" stopColor="var(--nf-chart-line)" stopOpacity="0" />
          </linearGradient>
        </defs>
        {ticks.map((t) => (
          <g key={t}>
            <line x1={padL} x2={w - padR} y1={y(t)} y2={y(t)} stroke="var(--nf-chart-gridline)" strokeWidth="1" />
            <text x={padL - 8} y={y(t) + 4} textAnchor="end" fontSize="12" fontWeight="400" fill="var(--nf-text-contrast)">{kTick(t)}</text>
          </g>
        ))}
        {area && <path d={area} fill="url(#nf-trend-area)" />}
        <path d={line} fill="none" stroke="var(--nf-chart-line)" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
        {points.map((p, i) => {
          const sel = p.id === selectedId;
          const lx = Math.min(Math.max(x(i), padL + 28), w - padR - 28);
          return (
            <g key={p.id} className={styles.chartHit} onClick={() => onSelect(p.id)}>
              <title>{`${p.label} · gross ${money(p.gross)} · payout ${money(p.payout)} · ${p.status}`}</title>
              <rect x={x(i) - slot / 2} y={padT} width={slot} height={innerH} fill="transparent" />
              <circle cx={x(i)} cy={y(p.gross)} r={sel ? 6 : 3.5} fill={sel || p.status !== "Open" ? "var(--nf-chart-line)" : "var(--nf-bg-canvas)"} stroke="var(--nf-chart-line)" strokeWidth="2" />
              {(!everyOther || i % 2 === n % 2) && (
                <text x={x(i)} y={H - 10} textAnchor="middle" fontSize="12" fontWeight={sel ? 600 : 400} fill={sel ? "var(--nf-text-brand)" : "var(--nf-text-contrast)"}>{p.label}</text>
              )}
              {sel && <text x={lx} y={y(p.gross) - 12} textAnchor="middle" fontSize="12" fontWeight="600" fill="var(--nf-text-primary)">{money(p.gross)}</text>}
            </g>
          );
        })}
      </svg>
    </div>
  );
}

const SignedMoney = ({ value, status, negate }: { value: number; status: PeriodStatus; negate?: boolean }) => {
  if (value === 0) return <Money value={0} kind="pending" />;
  if (negate) return <Money value={-Math.abs(value)} kind="debit" />;
  return <Money value={value} kind={moneyKind(value, status)} />;
};

export function CommissionsClient({ me, periods, monthly, rowsByPeriod, totals, lastUpdated, initialPeriod, counts }: CommissionsClientProps) {
  const { note, notify, dismiss } = useNote();
  const [selectedId, setSelectedId] = useState<string>(initialPeriod ?? periods[0]?.id ?? "");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(PAGE_SIZES[0]);
  const [openCard, setOpenCard] = useState<string | null>(initialPeriod ?? null);

  const idx = Math.max(0, periods.findIndex((p) => p.id === selectedId));
  const sel = periods[idx];
  const rank = RANKS[sel.paidAsRankIdx];
  const selRows = rowsByPeriod[sel.id] ?? {};
  const selRowCount = Object.values(selRows).reduce((a, b) => a + b, 0);

  const trend = useMemo(() => periods.slice(0, 12).reverse().map((p) => ({ id: p.id, label: fmtDateShort(p.end), gross: p.gross, payout: p.payout, status: p.status })), [periods]);

  const pages = Math.max(1, Math.ceil(periods.length / pageSize));
  const curPage = Math.min(page, pages);
  const pageRows = periods.slice((curPage - 1) * pageSize, curPage * pageSize);

  const strongLeft = sel.lv >= sel.rv;
  const weakOut = strongLeft ? sel.carryOutR : sel.carryOutL;
  const active = sel.pvq >= ACTIVE_PVQ;
  const nextRank = RANKS.find((r) => r.idx > sel.paidAsRankIdx && r.wklq > sel.wklq);
  const teamEligible = sel.paidAsRankIdx >= 1 && (sel.paidAsRankIdx < 5 || sel.pvq >= TEAM_COMM_PVQ_COACH);
  const retail = retailTier(sel.cvq);

  const select = (id: string) => { setSelectedId(id); setOpenCard(id); };
  const statement = (p: WeeklyPeriod) => notify(p.status === "Open" ? "Projection started" : "Statement started", `Your ${p.status === "Open" ? "projection" : "statement"} for ${fmtRange(p.start, p.end)} is being prepared and will download shortly.`);

  return (
    <main className="nf-main">
      <PageHead
        title="Commission Summary"
        sub={<span style={{ fontVariantNumeric: "tabular-nums" }}>Last updated {fmtDateTime(lastUpdated)} · {me.rankName}</span>}
        actions={<>
          <button type="button" className="nf-btn is-line" onClick={() => notify("Export queued", "We will email you the CSV when it is ready.")}><DownloadSimple size={20} />Export</button>
          <Link href="/commissions/details" className="nf-btn is-primary">View all commissions<ArrowRight size={20} /></Link>
        </>}
      />

      <CommissionTabs active="summary" counts={counts} />

      <div className={styles.stack}>
        {/* ── period picker ───────────────────────────────────────── */}
        <div className={styles.picker}>
          <div className={styles.pickerLeft}>
            <button type="button" className="nf-btn is-line is-icon" onClick={() => select(periods[idx + 1].id)} disabled={idx >= periods.length - 1} aria-label="Older period"><CaretLeft size={20} /></button>
            <select className={cx("nf-input", styles.pickerSelect)} value={sel.id} onChange={(e) => select(e.target.value)} aria-label="Commission period">
              {periods.map((p) => <option key={p.id} value={p.id}>{fmtRange(p.start, p.end)} · {p.status}</option>)}
            </select>
            <button type="button" className="nf-btn is-line is-icon" onClick={() => select(periods[idx - 1].id)} disabled={idx <= 0} aria-label="Newer period"><CaretRight size={20} /></button>
            <StatusBadge status={sel.status} />
          </div>
          <div className="nf-row nf-sm nf-muted is-wrap" style={{ gap: 8 }}>
            <span style={{ fontVariantNumeric: "tabular-nums" }}>Qualification window {fmtRange(sel.qualStart, sel.qualEnd)}</span>
            <span aria-hidden="true">·</span>
            <Link href={`/commissions/details?period=${sel.id}`} className="nf-row" style={{ gap: 4 }}>View {num(selRowCount)} detail row{selRowCount === 1 ? "" : "s"}<ArrowRight size={14} /></Link>
          </div>
        </div>

        {/* ── hero ────────────────────────────────────────────────── */}
        <section className="nf-hero">
          <div className={styles.heroTop}>
            <div className="nf-col" style={{ gap: 4 }}>
              <span className={styles.heroEyebrow}>{sel.status === "Paid" ? "Paid to you" : sel.status === "Committed" ? "Committed payout" : "Projected payout"} · {fmtRange(sel.start, sel.end)}</span>
              <span className={styles.heroAmount}>{money(sel.payout)}</span>
              <span className={styles.heroNote}>{heroNote(sel)}</span>
            </div>
            <div className="nf-col" style={{ alignItems: "flex-end", gap: 6 }}>
              <span className={styles.heroBadge}>{rank.name}</span>
              <span className={styles.heroNote}>Paid-as rank this period</span>
            </div>
          </div>
          <div className={styles.heroGrid}>
            {[
              { label: "Gross commissions", value: money(sel.gross) },
              { label: "Clawback", value: sel.clawback ? money(-sel.clawback) : money(0) },
              { label: "Processing fee", value: sel.fee ? money(-sel.fee) : money(0) },
              { label: sel.status === "Paid" ? "Paid date" : "Run date", value: fmtDate(sel.status === "Paid" ? sel.paidDate : sel.runDate) },
              { label: "Paid-as rank", value: rank.abbr + " · " + rank.name },
              { label: "Cycles", value: `${num(sel.cycles)} × $${sel.cycleValue}` },
            ].map((t) => (
              <div key={t.label} className={styles.heroTile}>
                <span className={styles.heroLabel}>{t.label}</span>
                <span className={styles.heroValue} title={t.value}>{t.value}</span>
              </div>
            ))}
          </div>
        </section>

        {/* ── breakdown + volumes/qualification ───────────────────── */}
        <div className={styles.twoOne}>
          <Card title="Bonus breakdown" sub={`Each weekly bonus for ${fmtRange(sel.start, sel.end)}, with the plan rule that applied at ${rank.name}`}>
            <div className="nf-table-wrap">
              <table className="nf-table">
                <thead>
                  <tr>
                    <th>Bonus</th>
                    <th>How it was calculated</th>
                    <th className="is-num">Rows</th>
                    <th className="is-num">Amount</th>
                  </tr>
                </thead>
                <tbody>
                  {WEEKLY_BONUSES.map((b) => {
                    const amount = sel.bonuses[b.key];
                    const rows = selRows[b.key] ?? 0;
                    return (
                      <tr key={b.key}>
                        <td className={styles.nowrap}>
                          <span className="nf-lead">{b.name}</span>
                          <span className="nf-support">{b.tree} tree{b.clawback ? " · clawback on returns" : ""}</span>
                        </td>
                        <td className={cx(styles.cellWrap, "nf-regular nf-subtle")}>{ruleFor(b.key, sel)}</td>
                        <td className="is-num">{rows ? <Link href={`/commissions/details?period=${sel.id}&bonus=${b.key}`}>{num(rows)}</Link> : <span className="nf-muted">0</span>}</td>
                        <td className="is-num"><SignedMoney value={amount} status={sel.status} /></td>
                      </tr>
                    );
                  })}
                  <tr className={styles.totalsRow}>
                    <td colSpan={3}>Gross commissions</td>
                    <td className="is-num"><SignedMoney value={sel.gross} status={sel.status} /></td>
                  </tr>
                  <tr>
                    <td colSpan={3}><span className="nf-lead">Clawback</span><span className="nf-support">Commissions reversed on returned orders</span></td>
                    <td className="is-num"><SignedMoney value={sel.clawback} status={sel.status} negate /></td>
                  </tr>
                  <tr>
                    <td colSpan={3}><span className="nf-lead">Processing fee</span><span className="nf-support">{money(CHECK_FEE)} direct deposit fee · payouts under {money(MIN_CHECK)} carry forward</span></td>
                    <td className="is-num"><SignedMoney value={sel.fee} status={sel.status} negate /></td>
                  </tr>
                  <tr className={styles.totalsRow}>
                    <td colSpan={3}>Payout</td>
                    <td className="is-num"><Money value={sel.payout} kind={sel.payout === 0 ? "pending" : moneyKind(sel.payout, sel.status)} /></td>
                  </tr>
                </tbody>
              </table>
            </div>
          </Card>

          <div className={styles.stack}>
            <Card title="Binary volumes" sub="Commissionable volume in your placement legs this week">
              <div className={styles.legs}>
                {(["L", "R"] as const).map((side) => {
                  const left = side === "L";
                  const total = left ? sel.lv : sel.rv;
                  const strong = left ? strongLeft : !strongLeft;
                  return (
                    <div key={side} className={styles.leg}>
                      <div className={styles.legHead}>
                        <span className={styles.legTitle}>{left ? "Left leg" : "Right leg"}</span>
                        <Badge tone={strong ? "brand" : "neutral"}>{strong ? "Strong" : "Weak"}</Badge>
                      </div>
                      <span className={styles.legTotal}>{num(total)}</span>
                      <div className={styles.kv}>
                        <div className={styles.kvRow}><span className={styles.kvLabel}>This week</span><span className={styles.kvValue}>{num(left ? sel.currentL : sel.currentR)}</span></div>
                        <div className={styles.kvRow}><span className={styles.kvLabel}>Carry-in</span><span className={styles.kvValue}>{num(left ? sel.carryInL : sel.carryInR)}</span></div>
                        <div className={styles.kvRow}><span className={styles.kvLabel}>Carry-out</span><span className={styles.kvValue}>{num(left ? sel.carryOutL : sel.carryOutR)}</span></div>
                      </div>
                    </div>
                  );
                })}
              </div>
              <div className={styles.kv}>
                <div className={styles.kvRow}><span className={styles.kvLabel}>Cycles</span><span className={styles.kvValue}>{num(sel.cycles)} × ${sel.cycleValue} = {money(sel.bonuses.team)}</span></div>
                <div className={styles.kvRow}><span className={styles.kvLabel}>Per cycle</span><span className={styles.kvValue}>{num(CYCLE_STRONG)} strong / {num(CYCLE_WEAK)} weak BCV</span></div>
              </div>
              <div className="nf-col" style={{ gap: 6 }}>
                <div className="nf-row is-between nf-sm"><span className="nf-muted">Weak-leg carry-out toward the next cycle</span><span className="nf-semibold" style={{ fontVariantNumeric: "tabular-nums" }}>{num(weakOut)} / {num(CYCLE_WEAK)}</span></div>
                <Progress value={weakOut / CYCLE_WEAK} />
              </div>
            </Card>

            <Card title="Qualification snapshot" sub={`Rolling five-week window ${fmtRange(sel.qualStart, sel.qualEnd)}`}>
              <div className={styles.kv}>
                <div className={styles.kvRow}><span className={styles.kvLabel}>Active</span><span className={styles.kvValue}><StatusBadge status={active ? "Yes" : "No"} /></span></div>
                <div className={styles.kvRow}><span className={styles.kvLabel}>Paid-as rank</span><span className={styles.kvValue}><RankBadge idx={sel.paidAsRankIdx} /></span></div>
                <div className={styles.kvRow}><span className={styles.kvLabel}>PV-Q <span className="nf-muted">· {num(ACTIVE_PVQ)} to be Active</span></span><span className={styles.kvValue}>{num(sel.pvq)}</span></div>
                <div className={styles.kvRow}><span className={styles.kvLabel}>CV-Q <span className="nf-muted">· retail tier {pct(retail.pct)}</span></span><span className={styles.kvValue}>{num(sel.cvq)}</span></div>
                <div className={styles.kvRow}><span className={styles.kvLabel}>WKL-Q <span className="nf-muted">· {rank.name} needs {num(rank.wklq)}</span></span><span className={styles.kvValue}>{num(sel.wklq)}</span></div>
                <div className={styles.kvRow}><span className={styles.kvLabel}>LV-Q / RV-Q</span><span className={styles.kvValue}>{num(sel.lvq)} / {num(sel.rvq)}</span></div>
                <div className={styles.kvRow}><span className={styles.kvLabel}>Personally sponsored active L / R <span className="nf-muted">· needs {rank.psLeft} / {rank.psRight}</span></span><span className={styles.kvValue}>{sel.psActiveLeft} / {sel.psActiveRight}</span></div>
                <div className={styles.kvRow}><span className={styles.kvLabel}>Personally sponsored active</span><span className={styles.kvValue}>{sel.psActive}</span></div>
                <div className={styles.kvRow}><span className={styles.kvLabel}>Team Commissions eligible</span><span className={styles.kvValue}><StatusBadge status={teamEligible ? "Yes" : "No"} /></span></div>
              </div>
              {nextRank && (
                <div className="nf-col" style={{ gap: 6 }}>
                  <div className="nf-row is-between nf-sm"><span className="nf-muted">WKL-Q toward {nextRank.name}</span><span className="nf-semibold" style={{ fontVariantNumeric: "tabular-nums" }}>{num(sel.wklq)} / {num(nextRank.wklq)}</span></div>
                  <Progress value={sel.wklq / nextRank.wklq} />
                </div>
              )}
            </Card>
          </div>
        </div>

        {/* ── trend + totals ──────────────────────────────────────── */}
        <div className={styles.twoOne}>
          <Card title="Earnings trend" sub="Gross commissions for the last 12 weekly periods. Select a point to load that period." actions={<span className={styles.chartLegend}><span><span className={styles.legendDot} style={{ background: "var(--nf-chart-line)" }} />Gross</span><span><span className={styles.legendDot} style={{ background: "var(--nf-bg-canvas)", boxShadow: "inset 0 0 0 2px var(--nf-chart-line)" }} />Open week</span></span>}>
            <TrendChart points={trend} selectedId={sel.id} onSelect={select} />
          </Card>
          <Card title="Totals" sub={`Closed weekly periods · ${totals.year} year to date and trailing windows`}>
            <div className="nf-grid-2" style={{ gap: 12 }}>
              <Metric label="Year to date gross" value={<span className="nf-metric-value is-md"><Money value={totals.ytdGross} kind="credit" /></span>} sub={`${totals.ytdPeriods} periods`} />
              <Metric label="Year to date paid out" value={<span className="nf-metric-value is-md"><Money value={totals.ytdPayout} kind="credit" /></span>} sub="After fees" />
              <Metric label="Trailing 4 weeks" value={<span className="nf-metric-value is-md">{money(totals.trailing4)}</span>} sub="Gross" />
              <Metric label="Trailing 12 weeks" value={<span className="nf-metric-value is-md">{money(totals.trailing12)}</span>} sub="Gross" />
            </div>
            <div className={styles.kv}>
              <div className={styles.kvRow}><span className={styles.kvLabel}>Highest weekly payout</span><span className={styles.kvValue}>{totals.highestId ? <button type="button" className="nf-btn is-text is-sm" style={{ height: 24, padding: 0 }} onClick={() => select(totals.highestId!)}>{money(totals.highest)}</button> : money(totals.highest)}</span></div>
              <div className={styles.kvRow}><span className={styles.kvLabel}>Monthly bonuses year to date</span><span className={styles.kvValue}>{money(totals.monthlyYtd)}</span></div>
              <div className={styles.kvRow}><span className={styles.kvLabel}>All closed periods on record</span><span className={styles.kvValue}>{money(totals.lifetimeGross)}</span></div>
            </div>
          </Card>
        </div>

        {/* ── weekly periods ──────────────────────────────────────── */}
        <Card title="Weekly periods" sub={`${num(periods.length)} Saturday–Friday periods · statements available as PDF`} actions={
          <div className="nf-alert is-info" style={{ padding: "8px 12px", maxWidth: 560 }}>
            <Info size={20} style={{ color: "var(--nf-icon-info)", flexShrink: 0 }} />
            <span className="nf-alert-body nf-sm">New U Life does not withhold taxes on commissions. You are responsible for any personal tax obligations in your market.</span>
          </div>
        }>
          <div className={cx(styles.tableOnly, "nf-col")} style={{ gap: 0 }}>
          <div className="nf-table-wrap">
            <table className={cx("nf-table", styles.wideTable)}>
              <thead>
                <tr>
                  <th>Period</th>
                  <th>Qualify dates</th>
                  <th className="is-num">Commission total</th>
                  <th className="is-num">Previous balance</th>
                  <th className="is-num">Clawback</th>
                  <th className="is-num">Fee</th>
                  <th className="is-num">Total payout</th>
                  <th className="is-num">Balance forward</th>
                  <th className="is-num">Statement</th>
                </tr>
              </thead>
              <tbody>
                {pageRows.map((p) => {
                  const prev = periods[periods.indexOf(p) + 1];
                  return (
                    <tr key={p.id} className={cx(styles.clickRow, p.id === sel.id && "is-selected")} onClick={() => select(p.id)} aria-selected={p.id === sel.id}>
                      <td className={styles.nowrap}>
                        <span className="nf-lead">{fmtRange(p.start, p.end)}</span>
                        <span className="nf-support"><StatusBadge status={p.status} /></span>
                      </td>
                      <td className={cx(styles.nowrap, "nf-regular")} style={{ fontVariantNumeric: "tabular-nums" }}>{fmtRange(p.qualStart, p.qualEnd)}</td>
                      <td className="is-num"><SignedMoney value={p.gross} status={p.status} /></td>
                      <td className="is-num"><SignedMoney value={prev?.balanceForward ?? 0} status={p.status} /></td>
                      <td className="is-num"><SignedMoney value={p.clawback} status={p.status} negate /></td>
                      <td className="is-num"><SignedMoney value={p.fee} status={p.status} negate /></td>
                      <td className="is-num"><Money value={p.payout} kind={p.payout === 0 ? "pending" : moneyKind(p.payout, p.status)} /></td>
                      <td className="is-num"><SignedMoney value={p.balanceForward} status={p.status} /></td>
                      <td className="is-num">
                        <button type="button" className="nf-btn is-text is-sm" style={{ height: 28, padding: "0 6px" }} onClick={(e) => { e.stopPropagation(); statement(p); }}>
                          <FilePdf size={16} />{p.status === "Open" ? "Projection" : "PDF"}
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <Pager page={curPage} pageSize={pageSize} total={periods.length} sizes={PAGE_SIZES} onPage={setPage} onPageSize={(n) => { setPageSize(n); setPage(1); }} noun="periods" />
          </div>

          {/* phone layout: one card per period, tap to expand */}
          <div className={styles.cardList}>
            {pageRows.map((p) => {
              const open = openCard === p.id;
              const prev = periods[periods.indexOf(p) + 1];
              return (
                <div key={p.id} className={cx(styles.rowCard, p.id === sel.id && styles.isSelected)} style={{ cursor: "default" }}>
                  <button type="button" className={styles.rowCardHead} style={{ background: "transparent", border: 0, padding: 0, width: "100%", textAlign: "left", font: "inherit", color: "inherit", cursor: "pointer" }} onClick={() => { select(p.id); setOpenCard(open ? null : p.id); }} aria-expanded={open}>
                    <span className="nf-col" style={{ gap: 5, minWidth: 0 }}>
                      <span className={styles.rowCardTitle}>{fmtRange(p.start, p.end)}</span>
                      <span className="nf-row" style={{ gap: 6 }}><StatusBadge status={p.status} /><span className={styles.rowCardMeta}>Qualify {fmtRange(p.qualStart, p.qualEnd)}</span></span>
                    </span>
                    <span className="nf-row" style={{ gap: 8, flexShrink: 0 }}>
                      <span className={styles.rowCardAmount}><Money value={p.payout} kind={p.payout === 0 ? "pending" : moneyKind(p.payout, p.status)} /></span>
                      {open ? <CaretUp size={16} style={{ color: "var(--nf-icon-contrast)" }} /> : <CaretDown size={16} style={{ color: "var(--nf-icon-contrast)" }} />}
                    </span>
                  </button>
                  {open && (
                    <>
                      <div className={styles.kv}>
                        <div className={styles.kvRow}><span className={styles.kvLabel}>Commission total</span><span className={styles.kvValue}><SignedMoney value={p.gross} status={p.status} /></span></div>
                        <div className={styles.kvRow}><span className={styles.kvLabel}>Previous balance</span><span className={styles.kvValue}><SignedMoney value={prev?.balanceForward ?? 0} status={p.status} /></span></div>
                        <div className={styles.kvRow}><span className={styles.kvLabel}>Clawback</span><span className={styles.kvValue}><SignedMoney value={p.clawback} status={p.status} negate /></span></div>
                        <div className={styles.kvRow}><span className={styles.kvLabel}>Fee</span><span className={styles.kvValue}><SignedMoney value={p.fee} status={p.status} negate /></span></div>
                        <div className={styles.kvRow}><span className={styles.kvLabel}>Total payout</span><span className={styles.kvValue}><Money value={p.payout} kind={p.payout === 0 ? "pending" : moneyKind(p.payout, p.status)} /></span></div>
                        <div className={styles.kvRow}><span className={styles.kvLabel}>Balance forward</span><span className={styles.kvValue}><SignedMoney value={p.balanceForward} status={p.status} /></span></div>
                        <div className={styles.kvRow}><span className={styles.kvLabel}>{p.status === "Paid" ? "Paid" : "Runs"}</span><span className={styles.kvValue}>{fmtDate(p.status === "Paid" ? p.paidDate : p.runDate)}</span></div>
                      </div>
                      <div className="nf-row" style={{ gap: 8 }}>
                        <button type="button" className="nf-btn is-line" style={{ flex: 1 }} onClick={() => statement(p)}><FilePdf size={20} />{p.status === "Open" ? "Projection" : "Statement"}</button>
                        <Link href={`/commissions/details?period=${p.id}`} className="nf-btn is-text" style={{ flex: 1 }}>Details<ArrowRight size={16} /></Link>
                      </div>
                    </>
                  )}
                </div>
              );
            })}
            <Pager page={curPage} pageSize={pageSize} total={periods.length} sizes={PAGE_SIZES} onPage={setPage} onPageSize={(n) => { setPageSize(n); setPage(1); }} noun="periods" />
          </div>
        </Card>

        {/* ── monthly bonuses ─────────────────────────────────────── */}
        <Card title="Monthly bonuses" sub="Core Bonus and the Velocity, Leadership and Presidential pools, paid on the month's lowest paid-as rank">
          <div className="nf-table-wrap">
            <table className={cx("nf-table", styles.midTable)}>
              <thead>
                <tr>
                  <th>Month</th>
                  <th>Paid-as</th>
                  <th className="is-num">Core Bonus</th>
                  <th className="is-num">Velocity Pool</th>
                  <th className="is-num">Leadership Pool</th>
                  <th className="is-num">Presidential Pool</th>
                  <th className="is-num">Total</th>
                </tr>
              </thead>
              <tbody>
                {monthly.map((m) => (
                  <tr key={m.id}>
                    <td className={styles.nowrap}><span className="nf-lead">{m.label}</span><span className="nf-support"><StatusBadge status={m.status} /></span></td>
                    <td><RankBadge idx={m.minPaidAsRankIdx} /></td>
                    <td className="is-num"><SignedMoney value={m.bonuses.core} status={m.status} /></td>
                    <td className="is-num"><SignedMoney value={m.bonuses.velocity} status={m.status} /><span className="nf-support">{m.shares.velocity} share{m.shares.velocity === 1 ? "" : "s"}</span></td>
                    <td className="is-num"><SignedMoney value={m.bonuses.leadership} status={m.status} /><span className="nf-support">{m.shares.leadership} share{m.shares.leadership === 1 ? "" : "s"}</span></td>
                    <td className="is-num"><SignedMoney value={m.bonuses.presidential} status={m.status} /><span className="nf-support">{m.shares.presidential} share{m.shares.presidential === 1 ? "" : "s"}</span></td>
                    <td className="is-num nf-lead"><Money value={m.total} kind={m.total === 0 ? "pending" : moneyKind(m.total, m.status)} /></td>
                  </tr>
                ))}
                <tr className={styles.totalsRow}>
                  <td colSpan={2}>Total · {monthly.length} months</td>
                  <td className="is-num">{money(monthly.reduce((a, m) => a + m.bonuses.core, 0))}</td>
                  <td className="is-num">{money(monthly.reduce((a, m) => a + m.bonuses.velocity, 0))}</td>
                  <td className="is-num">{money(monthly.reduce((a, m) => a + m.bonuses.leadership, 0))}</td>
                  <td className="is-num">{money(monthly.reduce((a, m) => a + m.bonuses.presidential, 0))}</td>
                  <td className="is-num">{money(monthly.reduce((a, m) => a + m.total, 0))}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </Card>
      </div>

      <Note note={note} onClose={dismiss} />
    </main>
  );
}

"use client";
import { useMemo, useState } from "react";
import Link from "next/link";
import { Gift, Check, CheckCircle, X, Clock, Minus, Warning, CalendarBlank, ArrowsClockwise, Coins, UsersThree, Info } from "@phosphor-icons/react";
import { PageHead, Card, Badge, Avatar, Progress, Empty, type Tone } from "@/components/ui";
import { LOYALTY_TIERS, LOYALTY_MIN_QV, LOYALTY_STRIKES, RETAIL_TIERS } from "@/lib/data/compplan";
import type { Loyalty } from "@/lib/data/types";
import { money, num, pct, fmtDate, fmtRange, cx } from "@/lib/format";
import s from "./rewards.module.css";

export interface MonthCell { key: string; label: string; state: "qualified" | "low" | "missed" | "pending" | "none"; qv: number; orderNumber: string | null; date: string | null; source: "order" | "record"; current: boolean }
export interface CreditRow { id: string; start: string; end: string; status: string; cvq: number; pct: number; credits: number }
export interface TeamNear { id: string; name: string; rank: string; level: number; status: string; nextStatus: string; months: number; strikes: number; tone: number }
interface AutoshipProps { id: string; productName: string; qty: number; frequency: string; dayOfMonth: number; nextDate: string | null; lastDate: string | null; status: string; qv: number; cv: number; amount: number; successfulOrders: number; createdDate: string }

const TIER_TONE: Record<string, Tone> = { Member: "neutral", Bronze: "warning", Silver: "info", Gold: "brand", Platinum: "purple" };

function addMonths(iso: string, n: number) {
  const d = new Date(iso + "T12:00:00Z");
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + n, Math.min(28, d.getUTCDate()))).toISOString().slice(0, 10);
}
function addDays(iso: string, n: number) { return new Date(new Date(iso + "T12:00:00Z").getTime() + n * 86400000).toISOString().slice(0, 10); }

export function RewardsClient({ me, autoship, months, credits, team, today }: {
  me: { first: string; name: string; id: string; loyalty: Loyalty };
  autoship: AutoshipProps | null;
  months: MonthCell[];
  credits: CreditRow[];
  team: { total: number; noAutoship: number; byTier: { status: string; count: number }[]; near: TeamNear[] };
  today: string;
}) {
  const L = me.loyalty;
  const tierIdx = LOYALTY_TIERS.findIndex((t) => t.status === L.status);
  const nextTier = L.nextStatus ? LOYALTY_TIERS.find((t) => t.status === L.nextStatus) : null;
  const ladderPct = Math.min(1, L.months / LOYALTY_TIERS[LOYALTY_TIERS.length - 1].months);

  // Autoship actions — client state with an inline note.
  const [nextDate, setNextDate] = useState(autoship?.nextDate ?? null);
  const [skipped, setSkipped] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [dateOpen, setDateOpen] = useState(false);
  const [draftDate, setDraftDate] = useState(autoship?.nextDate ?? today);
  const qvOk = (autoship?.qv ?? 0) > LOYALTY_MIN_QV;

  const saveDate = () => {
    if (!draftDate || draftDate < today) { setNote("Pick a date on or after today."); return; }
    setNextDate(draftDate);
    setDateOpen(false);
    setNote(`Your next autoship ships on ${fmtDate(draftDate)}. The change applies to this cycle only.`);
  };
  const skip = () => {
    if (!nextDate) return;
    const n = addMonths(nextDate, 1);
    setNextDate(n);
    setSkipped(true);
    setNote(`This month is skipped. A skipped month counts as a missed month for New U Rewards. Your next order ships ${fmtDate(n)}.`);
  };
  const undoSkip = () => { if (!autoship) return; setNextDate(autoship.nextDate); setSkipped(false); setNote("Your autoship is back on its original date."); };

  // Credits: earned = paid or committed periods; projected = open.
  const earned = useMemo(() => credits.filter((c) => c.status === "Paid" || c.status === "Committed").reduce((a, c) => a + c.credits, 0), [credits]);
  const projected = credits.find((c) => c.status === "Open")?.credits ?? 0;
  const [creditsShown, setCreditsShown] = useState(8);

  const qualifiedCount = months.filter((m) => m.state === "qualified").length;
  const missedCount = months.filter((m) => m.state === "missed").length;

  const nextLabel = nextTier
    ? `${nextTier.status} in ${L.monthsToNext} ${L.monthsToNext === 1 ? "month" : "months"}`
    : "You hold the top status";

  return (
    <main className="nf-main">
      <PageHead title="New U Rewards" sub="Autoship loyalty. Keep a qualifying autoship order each month and your status, and your benefits, step up with it." actions={<Link href="/orders/subscriptions" className="nf-btn is-line"><ArrowsClockwise size={20} /> Manage autoship</Link>} />

      {/* ── Hero ───────────────────────────────────────────── */}
      <section className={s.heroGrid}>
        <div className="nf-hero">
          <p className={s.heroTitle}>Your loyalty status</p>
          <h2 className={s.heroStatus}><Gift size={32} weight="regular" /> {L.status}</h2>
          <p style={{ margin: "8px 0 0", fontSize: 14, fontWeight: 400, opacity: 0.9 }}>
            {nextTier ? `${L.monthsToNext} more qualifying ${L.monthsToNext === 1 ? "month" : "months"} and you reach ${nextTier.status}. Your benefits apply to the autoship that ships after each status change.` : "Platinum is the highest status. Keep your monthly autoship going to hold it."}
          </p>
          <div className={s.heroTiles}>
            <div className="nf-hero-tile"><div className={s.heroTileLabel}>Consecutive months</div><div className={s.heroTileValue}>{L.months}</div><div className={s.heroTileSub}>qualifying autoship orders</div></div>
            <div className="nf-hero-tile"><div className={s.heroTileLabel}>Missed months</div><div className={s.heroTileValue}>{L.strikes} of {LOYALTY_STRIKES}</div><div className={s.heroTileSub}>in the last 12 months</div></div>
            <div className="nf-hero-tile"><div className={s.heroTileLabel}>Next status</div><div className={s.heroTileValue}>{nextTier?.status ?? "—"}</div><div className={s.heroTileSub}>{nextLabel}</div></div>
            <div className="nf-hero-tile"><div className={s.heroTileLabel}>Reset date</div><div className={s.heroTileValue} style={{ fontSize: 16 }}>{fmtDate(L.resetDate)}</div><div className={s.heroTileSub}>one year from your first qualified order</div></div>
          </div>
        </div>
        <Card title="Your benefits right now" sub={`${L.status} status`}>
          <ul className={s.perks} style={{ fontSize: 14, gap: 8 }}>
            {LOYALTY_TIERS[Math.max(0, tierIdx)].perks.map((p) => <li key={p}><CheckCircle size={18} /> {p}</li>)}
          </ul>
          {nextTier && (
            <div className="nf-col" style={{ gap: 8 }}>
              <div className="nf-row is-between nf-sm nf-muted"><span>Progress to {nextTier.status}</span><span className="nf-tabular">{L.months} / {nextTier.months} months</span></div>
              <Progress value={L.months / nextTier.months} />
              <span className="nf-row-meta">Unlocks: {nextTier.perks.filter((p) => !(LOYALTY_TIERS[Math.max(0, tierIdx)].perks as readonly string[]).includes(p)).join(" · ") || nextTier.perks.join(" · ")}</span>
            </div>
          )}
        </Card>
      </section>

      {/* ── Ladder ─────────────────────────────────────────── */}
      <Card title="Status ladder" sub="Each status unlocks on the autoship after you reach the month count.">
        <div className={s.ladder}>
          <div className={s.ladderTrack} />
          <div className={s.ladderFill} style={{ width: `calc(${ladderPct * 80}%)` }} />
          {LOYALTY_TIERS.map((t, i) => {
            const done = i < tierIdx || (i === 0);
            const current = i === tierIdx;
            return (
              <div key={t.status} className={cx(s.step, done && !current && s.isDone, current && s.isCurrent, i > tierIdx && s.isFuture)}>
                <span className={s.stepDot}>{current ? <Gift size={18} /> : done ? <Check size={18} /> : t.months}</span>
                <div className={s.stepBody}>
                  <div className={s.stepName}>{t.status}{current && <> <Badge tone="brand">You are here</Badge></>}</div>
                  <div className={s.stepMonths}>{t.months === 0 ? "Start" : `${t.months} consecutive months`}</div>
                  <ul className={s.perks}>{t.perks.map((p) => <li key={p}><Check size={12} /> {p}</li>)}</ul>
                </div>
              </div>
            );
          })}
        </div>
      </Card>

      {/* ── How it works / What you can expect ─────────────── */}
      <div className="nf-grid-2">
        <Card title="How it works">
          <ol className={s.rules}>
            <li><span className={s.ruleNum}>1</span><span><strong>Place an autoship order each month</strong>A qualifying order is an autoship with more than {LOYALTY_MIN_QV} QV. Maintenance packs do not count.</span></li>
            <li><span className={s.ruleNum}>2</span><span><strong>Your month counter goes up</strong>Each qualifying order adds one to your consecutive-month count.</span></li>
            <li><span className={s.ruleNum}>3</span><span><strong>Your counter sets your status</strong>Bronze at {LOYALTY_TIERS[1].months}, Silver at {LOYALTY_TIERS[2].months}, Gold at {LOYALTY_TIERS[3].months}, Platinum at {LOYALTY_TIERS[4].months} months.</span></li>
            <li><span className={s.ruleNum}>4</span><span><strong>Benefits apply to the next autoship</strong>When your status changes, the new benefits show up on the order that ships next.</span></li>
            <li><span className={s.ruleNum}>5</span><span><strong>Three missed months reset the streak</strong>{LOYALTY_STRIKES} missed months within any 12 take your counter and status back to the start. Your reset date moves to one year from your next qualified order.</span></li>
          </ol>
        </Card>
        <Card title="What you can expect">
          <ul className={s.rules}>
            <li><Info size={20} style={{ color: "var(--nf-icon-info)", flexShrink: 0 }} /><span><strong>Tracked for you</strong>We keep four things on your record: Loyalty Status, Missed Months, Month Counter and Reset Date. You can see all four at the top of this page.</span></li>
            <li><Info size={20} style={{ color: "var(--nf-icon-info)", flexShrink: 0 }} /><span><strong>Skips count as a miss</strong>Skipping or pausing a month is a missed month. Moving your ship date within the same month is not.</span></li>
            <li><Info size={20} style={{ color: "var(--nf-icon-info)", flexShrink: 0 }} /><span><strong>Returns undo the month</strong>If an autoship order is returned, that month no longer qualifies.</span></li>
            <li><Info size={20} style={{ color: "var(--nf-icon-info)", flexShrink: 0 }} /><span><strong>Keep the volume up</strong>If your autoship drops to {LOYALTY_MIN_QV} QV or below, the order ships but does not count. Add a product to stay above the line.</span></li>
          </ul>
        </Card>
      </div>

      {/* ── My autoship ────────────────────────────────────── */}
      <Card title="Your autoship" sub={autoship ? `Set up ${fmtDate(autoship.createdDate)} · ${autoship.successfulOrders} orders so far` : undefined} actions={autoship && <Link href="/orders/subscriptions" className="nf-btn is-text is-sm">Open subscription</Link>}>
        {!autoship ? (
          <Empty icon={<ArrowsClockwise size={24} />} title="You do not have an autoship yet" body={`Set one up with more than ${LOYALTY_MIN_QV} QV and your first qualifying month starts with the next order.`} action={<Link href="/orders/subscriptions" className="nf-btn is-primary">Set up autoship</Link>} />
        ) : (
          <div className="nf-col" style={{ gap: 20 }}>
            <div className="nf-grid-4" style={{ gap: 12 }}>
              <div className="nf-col" style={{ gap: 2 }}><span className="nf-row-meta">Product</span><span className="nf-row-title">{autoship.productName}{autoship.qty > 1 ? ` × ${autoship.qty}` : ""}</span></div>
              <div className="nf-col" style={{ gap: 2 }}><span className="nf-row-meta">Next ship date</span><span className="nf-row-title nf-row" style={{ gap: 6 }}><CalendarBlank size={16} /> {fmtDate(nextDate)}{skipped && <Badge tone="warning">Skipped</Badge>}</span></div>
              <div className="nf-col" style={{ gap: 2 }}><span className="nf-row-meta">Amount</span><span className="nf-row-title nf-tabular">{money(autoship.amount)}</span></div>
              <div className="nf-col" style={{ gap: 2 }}><span className="nf-row-meta">Frequency</span><span className="nf-row-title">{autoship.frequency} · day {autoship.dayOfMonth}</span></div>
            </div>
            <div>
              <div className="nf-row is-between" style={{ marginBottom: 8 }}>
                <span className="nf-row-title">{num(autoship.qv)} QV on each order</span>
                <Badge tone={qvOk ? "success" : "warning"} dot>{qvOk ? "Qualifies for rewards" : `Needs more than ${LOYALTY_MIN_QV} QV`}</Badge>
              </div>
              <div className={cx(s.qvBar, !qvOk && s.isLow)}>
                <div style={{ width: `${Math.min(100, (autoship.qv / Math.max(autoship.qv, LOYALTY_MIN_QV * 1.6)) * 100)}%` }} />
                <span className={s.qvMark} style={{ left: `${(LOYALTY_MIN_QV / Math.max(autoship.qv, LOYALTY_MIN_QV * 1.6)) * 100}%` }} title={`${LOYALTY_MIN_QV} QV qualifying line`} />
              </div>
              <div className={s.qvLabels}><span>0 QV</span><span>{LOYALTY_MIN_QV} QV qualifying line</span><span>{num(Math.max(autoship.qv, LOYALTY_MIN_QV * 1.6))} QV</span></div>
            </div>
            <div className="nf-row is-wrap">
              <button type="button" className="nf-btn is-line" onClick={() => { setDateOpen((v) => !v); setNote(null); }}><CalendarBlank size={20} /> Change ship date</button>
              {skipped ? <button type="button" className="nf-btn is-line" onClick={undoSkip}>Undo skip</button> : <button type="button" className="nf-btn is-line" onClick={skip}>Skip this month</button>}
            </div>
            {dateOpen && (
              <div className="nf-row is-wrap" style={{ alignItems: "flex-end" }}>
                <label className="nf-field" style={{ flex: "1 1 200px" }}>
                  <span className="nf-label">New ship date</span>
                  <input type="date" className="nf-input" value={draftDate} min={today} max={addDays(today, 60)} onChange={(e) => setDraftDate(e.target.value)} />
                  <span className="nf-helper">Keep it inside the same month to protect your streak.</span>
                </label>
                <button type="button" className="nf-btn is-primary" onClick={saveDate}>Save date</button>
                <button type="button" className="nf-btn is-text" onClick={() => setDateOpen(false)}>Cancel</button>
              </div>
            )}
            {note && <div className={s.note}><Check size={20} /> <span>{note}</span></div>}
          </div>
        )}
      </Card>

      {/* ── Streak calendar ────────────────────────────────── */}
      <Card title="Your last 12 months" sub={`${qualifiedCount} qualifying ${qualifiedCount === 1 ? "month" : "months"} · ${missedCount} missed`}>
        <div className={s.calendar}>
          {months.map((m) => {
            const Icon = m.state === "qualified" ? Check : m.state === "low" ? Warning : m.state === "missed" ? X : m.state === "pending" ? Clock : Minus;
            const title = m.state === "qualified" ? `Qualified · ${m.qv} QV${m.orderNumber ? ` · order ${m.orderNumber}` : ""}` : m.state === "low" ? `Order placed with ${m.qv} QV — below the ${LOYALTY_MIN_QV} QV line` : m.state === "missed" ? "No autoship order this month" : m.state === "pending" ? "This month's order has not shipped yet" : "No record";
            return (
              <div key={m.key} className={cx(s.cell, s[m.state], m.current && s.isCurrent)} title={title}>
                <span className={s.cellIcon}><Icon size={14} /></span>
                <span className={s.cellLabel}>{m.label}</span>
                <span className={s.cellQv}>{m.state === "qualified" || m.state === "low" ? `${m.qv} QV` : m.state === "pending" ? "Due" : m.state === "missed" ? "Missed" : "—"}</span>
              </div>
            );
          })}
        </div>
        <div className={s.legend}>
          <span><i className={s.legendDot} style={{ background: "var(--nf-bg-success-default)" }} /> Qualified (more than {LOYALTY_MIN_QV} QV)</span>
          <span><i className={s.legendDot} style={{ background: "var(--nf-bg-warning-default)" }} /> Shipped, below the line</span>
          <span><i className={s.legendDot} style={{ background: "var(--nf-bg-error-default)" }} /> Missed month</span>
          <span><i className={s.legendDot} style={{ background: "var(--nf-bg-info-default)" }} /> This month, not shipped yet</span>
        </div>
        {months.some((m) => m.source === "record") && <span className="nf-row-meta">Months older than your order history come from your loyalty record.</span>}
      </Card>

      {/* ── Product credits ────────────────────────────────── */}
      <div className="nf-split">
        <Card title="Product credits" sub="Earned from the Retail Commissions tier you reach each weekly period." flush>
          <div style={{ padding: "0 20px 20px" }}>
            <div className="nf-grid-3" style={{ gap: 12 }}>
              <div className="nf-col" style={{ gap: 2 }}><span className="nf-row-meta">Credits earned</span><span className="nf-metric-value is-md nf-row" style={{ gap: 8 }}><Coins size={20} style={{ color: "var(--nf-icon-brand)" }} /> {num(earned)}</span></div>
              <div className="nf-col" style={{ gap: 2 }}><span className="nf-row-meta">Projected this period</span><span className="nf-metric-value is-md">{num(projected)}</span></div>
              <div className="nf-col" style={{ gap: 2 }}><span className="nf-row-meta">Current CV-Q</span><span className="nf-metric-value is-md">{num(credits[0]?.cvq ?? 0)}</span></div>
            </div>
          </div>
          <div className="nf-table-wrap" style={{ borderRadius: 0, boxShadow: "none" }}>
            <table className="nf-table">
              <thead><tr><th>Period</th><th>Status</th><th className="is-num">CV-Q</th><th className="is-num">Retail rate</th><th className="is-num">Credits</th></tr></thead>
              <tbody>
                {credits.slice(0, creditsShown).map((c) => (
                  <tr key={c.id}>
                    <td><span className="nf-lead">{fmtRange(c.start, c.end)}</span></td>
                    <td><Badge tone={c.status === "Paid" ? "success" : c.status === "Committed" ? "info" : c.status === "Open" ? "warning" : "neutral"} dot>{c.status}</Badge></td>
                    <td className="is-num">{num(c.cvq, 2)}</td>
                    <td className="is-num">{pct(c.pct)}</td>
                    <td className="is-num">{c.credits ? <span style={{ color: c.status === "Open" ? "var(--nf-text-contrast)" : "var(--nf-text-success)" }}>{c.status === "Open" ? "~" : "+"}{c.credits}</span> : <span className="nf-muted">0</span>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {credits.length > creditsShown && <div className="nf-pager"><span>Showing {creditsShown} of {credits.length} periods</span><button type="button" className="nf-btn is-text is-sm" onClick={() => setCreditsShown(credits.length)}>Show all</button></div>}
        </Card>
        <Card title="Credit tiers" sub="Your rolling 5-week customer volume sets both.">
          <div className="nf-table-wrap">
            <table className="nf-table">
              <thead><tr><th>CV-Q</th><th className="is-num">Rate</th><th className="is-num">Credits</th></tr></thead>
              <tbody>
                {RETAIL_TIERS.map((t) => {
                  const active = (credits[0]?.cvq ?? 0) >= t.min && (credits[0]?.cvq ?? 0) <= t.max;
                  return (
                    <tr key={t.min} className={cx(active && "is-selected")}>
                      <td><span className="nf-lead">{t.max === Infinity ? `${num(t.min)}+` : `${num(t.min)} – ${num(t.max, 2)}`}</span>{active && <span className="nf-support">Your tier this period</span>}</td>
                      <td className="is-num">{pct(t.pct)}</td>
                      <td className="is-num">{t.credits}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <span className="nf-row-meta">Credits apply to product on your next order. Rates follow Compensation Plan v11.2.</span>
        </Card>
      </div>

      {/* ── Team loyalty ───────────────────────────────────── */}
      <Card title="Team loyalty" sub={`${team.total} distributors in your organization have an autoship · ${team.noAutoship} do not`} actions={<Link href="/organization/distributors" className="nf-btn is-text is-sm">Open distributor groups</Link>}>
        <div className={s.tierCounts}>
          {team.byTier.map((t) => (
            <div key={t.status} className={s.tierCount}><span className={s.l}><Badge tone={TIER_TONE[t.status]}>{t.status}</Badge></span><span className={s.n}>{num(t.count)}</span></div>
          ))}
        </div>
        <div>
          <h3 className="nf-card-title" style={{ fontSize: 14, marginBottom: 4 }}>One month from the next status</h3>
          <p className="nf-row-meta" style={{ margin: 0 }}>A quick note before their ship date helps them keep the streak going.</p>
        </div>
        {team.near.length === 0 ? (
          <Empty icon={<UsersThree size={24} />} title="No one is one month out right now" body="When a team member is one qualifying month from their next status, they show up here." />
        ) : (
          <div className="nf-table-wrap">
            <table className="nf-table">
              <thead><tr><th>Distributor</th><th>Rank</th><th>Status</th><th>Next</th><th className="is-num">Months</th><th className="is-num">Missed</th></tr></thead>
              <tbody>
                {team.near.map((r) => (
                  <tr key={r.id}>
                    <td><span className="nf-row" style={{ gap: 10 }}><Avatar name={r.name} size={32} tone={r.tone} /><span><Link href={`/organization/distributors?member=${r.id}`} className="nf-lead">{r.name}</Link><span className="nf-support">{r.id} · Level {r.level}</span></span></span></td>
                    <td>{r.rank}</td>
                    <td><Badge tone={TIER_TONE[r.status]}>{r.status}</Badge></td>
                    <td><Badge tone={TIER_TONE[r.nextStatus]}>{r.nextStatus}</Badge></td>
                    <td className="is-num">{r.months}</td>
                    <td className="is-num">{r.strikes} / {LOYALTY_STRIKES}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </main>
  );
}

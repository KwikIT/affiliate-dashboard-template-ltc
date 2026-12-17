"use client";
import { useEffect, useMemo, useState, type ComponentType } from "react";
import Link from "next/link";
import type { IconProps } from "@phosphor-icons/react";
import { ArrowUp, CheckCircle, Confetti, CrownSimple, Envelope, ChatCircleText, DeviceMobile, Medal, PaperPlaneTilt, ShoppingBagOpen, Sparkle, TrendUp, Trophy, UserPlus, UsersThree, X } from "@phosphor-icons/react";
import { Avatar, Badge, Card, Empty, Metric, PageHead, Progress, RankBadge } from "@/components/ui";
import { cx, fmtDate, money, num } from "@/lib/format";
import { RANKS } from "@/lib/data/compplan";
import s from "./recognition.module.css";

/* ───────────────────────── types shared with page.tsx ───────────────────────── */
export type Window = 7 | 30 | 90;
export interface PersonMeta { name: string; first: string; leg: "left" | "right"; personal: boolean; market: string; rankIdx: number; level: number; tone: number }
export interface RecognitionProps {
  today: string;
  me: { first: string; name: string; rankName: string };
  markets: string[];
  people: Record<string, PersonMeta>;
  rank: {
    advancements: { repId: string; name: string; fromRankIdx: number; toRankIdx: number; date: string; weeksSinceLast: number | null }[];
    close: { repId: string; name: string; rankIdx: number; nextRankIdx: number; pct: number; wklq: number; need: number }[];
    firstChecks: { repId: string; name: string; amount: number; date: string }[];
    personalHighs: { repId: string; name: string; amount: number; previous: number; date: string }[];
  };
  velocity: {
    sellers: Record<Window, { repId: string; volume: number; orders: number }[]>;
    enrollers: Record<Window, { repId: string; customers: number; distributors: number }[]>;
    firstCustomer: { repId: string; name: string; customerName: string; date: string }[];
    firstDistributor: { repId: string; name: string; recruitName: string; date: string }[];
  };
}
type Icon = ComponentType<IconProps>;
type Channel = "Email" | "SMS" | "In-app";
interface NoteTarget { key: string; repId: string; context: string; draft: string }

const dayMs = 86400000;
const parse = (iso: string) => new Date(iso.length === 10 ? iso + "T12:00:00Z" : iso).getTime();
const daysSince = (today: string, iso: string) => Math.round((parse(today) - parse(iso)) / dayMs);
const CHANNELS: { id: Channel; Icon: Icon }[] = [{ id: "In-app", Icon: DeviceMobile }, { id: "Email", Icon: Envelope }, { id: "SMS", Icon: ChatCircleText }];

export function RecognitionClient({ today, me, markets, people, rank, velocity }: RecognitionProps) {
  const [period, setPeriod] = useState<Window>(30);
  const [leg, setLeg] = useState<"both" | "left" | "right">("both");
  const [tree, setTree] = useState<"binary" | "personal">("binary");
  const [market, setMarket] = useState("All");
  const [tab, setTab] = useState<"rank" | "velocity">("rank");
  const [note, setNote] = useState<(NoteTarget & { open: boolean; channel: Channel; sent: boolean }) | null>(null);
  const [queued, setQueued] = useState<Record<string, Channel>>({});
  const [toast, setToast] = useState<string | null>(null);
  useEffect(() => { if (!toast) return; const t = setTimeout(() => setToast(null), 4500); return () => clearTimeout(t); }, [toast]);

  /* the four filters — leg / tree / market read the person; period reads the item's date where it has one */
  const fits = (repId: string) => {
    const p = people[repId];
    if (!p) return false;
    if (leg !== "both" && p.leg !== leg) return false;
    if (tree === "personal" && !p.personal) return false;
    if (market !== "All" && p.market !== market) return false;
    return true;
  };
  const inPeriod = (date: string) => daysSince(today, date) <= period;

  const advancements = useMemo(() => rank.advancements.filter((a) => fits(a.repId) && inPeriod(a.date)), [rank, period, leg, tree, market]); // eslint-disable-line react-hooks/exhaustive-deps
  const close = useMemo(() => rank.close.filter((c) => fits(c.repId)), [rank, leg, tree, market]); // eslint-disable-line react-hooks/exhaustive-deps
  const firstChecks = rank.firstChecks.filter((f) => fits(f.repId) && inPeriod(f.date));
  const highs = rank.personalHighs.filter((h) => fits(h.repId) && inPeriod(h.date));
  const sellers = velocity.sellers[period].filter((x) => fits(x.repId)).slice(0, 10);
  const enrollers = velocity.enrollers[period].filter((x) => fits(x.repId)).slice(0, 10);
  const firstCustomer = velocity.firstCustomer.filter((f) => fits(f.repId) && inPeriod(f.date));
  const firstDistributor = velocity.firstDistributor.filter((f) => fits(f.repId) && inPeriod(f.date));

  const openNote = (t: NoteTarget) => setNote({ ...t, open: true, channel: "In-app", sent: false });
  const sendNote = () => {
    if (!note) return;
    setQueued((q) => ({ ...q, [note.key]: note.channel }));
    setNote((n) => (n ? { ...n, sent: true } : n));
    setToast(`Your note to ${people[note.repId]?.first ?? "them"} is queued and will go out by ${note.channel === "In-app" ? "in-app message" : note.channel} in a few minutes.`);
  };
  const periodLabel = `last ${period} days`;
  const scopeLabel = [leg !== "both" && `${leg} leg`, tree === "personal" && "personally sponsored", market !== "All" && market].filter(Boolean).join(" · ");

  const NoteButton = ({ t }: { t: NoteTarget }) => queued[t.key]
    ? <span className={s.queued}><CheckCircle size={14} weight="fill" />Note queued</span>
    : <button type="button" className="nf-btn is-line is-sm" onClick={() => openNote(t)}><PaperPlaneTilt size={14} />Send a note</button>;
  const Person = ({ repId, fallback }: { repId: string; fallback: string }) => {
    const p = people[repId];
    return <Link href={`/organization/distributors?member=${repId}`} className={s.rowName}>{p?.name ?? fallback}</Link>;
  };
  const metaLine = (repId: string) => { const p = people[repId]; return p ? `${RANKS[p.rankIdx].name} · Level ${p.level} · ${p.leg} leg` : ""; };

  return (
    <main className="nf-main">
      <PageHead
        title="Recognition"
        sub="Who moved this period and who is about to. Celebrate the people behind the numbers while it is still fresh — a short note from you is worth more than a badge."
        actions={<button type="button" className="nf-btn is-line" onClick={() => setToast("Report export started. Prototype — nothing is sent.")}>Export report</button>}
      />

      <div className={s.filters}>
        <div className="nf-seg" role="tablist" aria-label="Period">
          {([7, 30, 90] as Window[]).map((w) => <button key={w} type="button" role="tab" aria-selected={period === w} className={cx(period === w && "is-active")} onClick={() => setPeriod(w)}>{w} days</button>)}
        </div>
        <select className="nf-input" value={leg} onChange={(e) => setLeg(e.target.value as typeof leg)} aria-label="Leg"><option value="both">Both legs</option><option value="left">Left leg</option><option value="right">Right leg</option></select>
        <select className="nf-input" value={tree} onChange={(e) => setTree(e.target.value as typeof tree)} aria-label="Tree"><option value="binary">Whole placement tree</option><option value="personal">Personally sponsored only</option></select>
        <select className="nf-input" value={market} onChange={(e) => setMarket(e.target.value)} aria-label="Market"><option value="All">All markets</option>{markets.map((m) => <option key={m} value={m}>{m}</option>)}</select>
        {scopeLabel && <button type="button" className="nf-btn is-text is-sm" onClick={() => { setLeg("both"); setTree("binary"); setMarket("All"); }}>Clear filters</button>}
      </div>

      <div className={s.summary}>
        <Metric label="New ranks" value={num(advancements.length)} sub={periodLabel} icon={<Medal size={20} />} />
        <Metric label="Close to next rank" value={num(close.length)} sub="60% or more of the way" icon={<TrendUp size={20} />} />
        <Metric label="First checks" value={num(firstChecks.length)} sub={periodLabel} icon={<Sparkle size={20} />} />
        <Metric label="New enrollments" value={num(enrollers.reduce((a, e) => a + e.customers + e.distributors, 0))} sub={`${periodLabel}${scopeLabel ? ` · ${scopeLabel}` : ""}`} icon={<UserPlus size={20} />} />
      </div>

      <div className="nf-tabs" style={{ overflowX: "auto" }}>
        <button type="button" className={cx("nf-tab", tab === "rank" && "is-active")} onClick={() => setTab("rank")}>Rank Report</button>
        <button type="button" className={cx("nf-tab", tab === "velocity" && "is-active")} onClick={() => setTab("velocity")}>Team Velocity</button>
      </div>

      {tab === "rank" && (
        <div className={s.grid}>
          <Card title="New ranks" sub={`Paid-as rank went up · ${periodLabel}`} actions={<span className={cx(s.tile, s.gold)}><Medal size={20} /></span>}>
            {advancements.length === 0 ? <Empty title="No rank advancements in this window" body="Widen the period or clear a filter to see who moved up." /> : (
              <div>{advancements.map((a) => { const t: NoteTarget = { key: `rank:${a.repId}`, repId: a.repId, context: `Reached ${RANKS[a.toRankIdx].name} on ${fmtDate(a.date)}`, draft: `Hi ${people[a.repId]?.first ?? a.name.split(" ")[0]}, you are paid as ${RANKS[a.toRankIdx].name} this period, up from ${RANKS[a.fromRankIdx].name}. That is a real step and the team noticed. Let me know when you have ten minutes — I want to hear how you did it.` }; return (
                <div key={a.repId} className={s.row}>
                  <Avatar name={a.name} size={40} tone={people[a.repId]?.tone} />
                  <div className={s.rowMain}>
                    <Person repId={a.repId} fallback={a.name} />
                    <span className="nf-row is-wrap" style={{ gap: 6 }}><RankBadge idx={a.fromRankIdx} /><ArrowUp size={12} style={{ color: "var(--nf-icon-success)" }} /><RankBadge idx={a.toRankIdx} /></span>
                    <span className={s.rowMeta}>{fmtDate(a.date)} · {a.weeksSinceLast === null ? "first advancement on record" : a.weeksSinceLast === 1 ? "one week since their last advancement" : `${a.weeksSinceLast} weeks since their last advancement`}</span>
                  </div>
                  <div className={s.rowSide}><NoteButton t={t} /></div>
                </div>
              ); })}</div>
            )}
          </Card>

          <Card title="Close to their next rank" sub="Weak-leg volume against the next requirement" actions={<span className={s.tile}><TrendUp size={20} /></span>}>
            {close.length === 0 ? <Empty title="Nobody is within reach right now" body="Clear a filter to widen the view." /> : (
              <div>{close.map((c) => { const short = Math.max(0, Math.round(c.need - c.wklq)); const t: NoteTarget = { key: `close:${c.repId}`, repId: c.repId, context: `${Math.round(c.pct * 100)}% of the way to ${RANKS[c.nextRankIdx].name}`, draft: `Hi ${people[c.repId]?.first ?? c.name.split(" ")[0]}, you are ${num(short)} QV on your weak leg away from ${RANKS[c.nextRankIdx].name}. One strong week closes it. Tell me where you want help.` }; return (
                <div key={c.repId} className={s.row}>
                  <Avatar name={c.name} size={40} tone={people[c.repId]?.tone} />
                  <div className={s.rowMain}>
                    <div className="nf-row is-between" style={{ gap: 8 }}><Person repId={c.repId} fallback={c.name} /><span className="nf-sm nf-semibold nf-tabular">{Math.round(c.pct * 100)}%</span></div>
                    <Progress value={c.pct} tone={c.pct >= 0.85 ? "success" : undefined} />
                    <span className={s.rowMeta}>{RANKS[c.rankIdx].name} → {RANKS[c.nextRankIdx].name} · {num(Math.round(c.wklq))} of {num(c.need)} weak-leg QV · {num(short)} short</span>
                  </div>
                  <div className={s.rowSide}><NoteButton t={t} /></div>
                </div>
              ); })}</div>
            )}
          </Card>

          <Card title="First checks" sub={`Their first commission of $20 or more · ${periodLabel}`} actions={<span className={cx(s.tile, s.success)}><Sparkle size={20} /></span>}>
            {firstChecks.length === 0 ? <Empty title="No first checks in this window" body="Widen the period to see more." /> : (
              <div>{firstChecks.map((f) => { const t: NoteTarget = { key: `first:${f.repId}`, repId: f.repId, context: `First check of ${money(f.amount)} on ${fmtDate(f.date)}`, draft: `Hi ${people[f.repId]?.first ?? f.name.split(" ")[0]}, your first commission of ${money(f.amount)} is on the way. The first one is the hardest to earn. Here is to many more.` }; return (
                <div key={f.repId} className={s.row}>
                  <Avatar name={f.name} size={40} tone={people[f.repId]?.tone} />
                  <div className={s.rowMain}><Person repId={f.repId} fallback={f.name} /><span className={s.rowMeta}>{fmtDate(f.date)} · {metaLine(f.repId)}</span></div>
                  <div className={s.rowSide}><span className={cx(s.amount, "nf-money is-credit")}>{money(f.amount)}</span><NoteButton t={t} /></div>
                </div>
              ); })}</div>
            )}
          </Card>

          <Card title="New personal highs" sub={`Best week of commissions so far · ${periodLabel}`} actions={<span className={cx(s.tile, s.accent)}><Trophy size={20} /></span>}>
            {highs.length === 0 ? <Empty title="No new personal highs in this window" body="Widen the period or clear a filter." /> : (
              <div>{highs.map((h) => { const t: NoteTarget = { key: `high:${h.repId}`, repId: h.repId, context: `New high of ${money(h.amount)}, up from ${money(h.previous)}`, draft: `Hi ${people[h.repId]?.first ?? h.name.split(" ")[0]}, ${money(h.amount)} is your best week yet, up from ${money(h.previous)}. Well earned. What changed this week? I would like to share it with the team.` }; return (
                <div key={h.repId} className={s.row}>
                  <Avatar name={h.name} size={40} tone={people[h.repId]?.tone} />
                  <div className={s.rowMain}><Person repId={h.repId} fallback={h.name} /><span className={s.rowMeta}>{fmtDate(h.date)} · previous best {money(h.previous)} · {h.previous > 0 ? `+${Math.round(((h.amount - h.previous) / h.previous) * 100)}%` : "first paid week"}</span></div>
                  <div className={s.rowSide}><span className={cx(s.amount, "nf-money is-credit")}>{money(h.amount)}</span><NoteButton t={t} /></div>
                </div>
              ); })}</div>
            )}
          </Card>
        </div>
      )}

      {tab === "velocity" && (
        <div className={s.grid}>
          <Card title="Top by sales volume" sub={`Own and customer orders · ${periodLabel}`} actions={<span className={cx(s.tile, s.gold)}><Trophy size={20} /></span>} flush>
            {sellers.length === 0 ? <Empty title="No volume in this window" body="Widen the period or clear a filter." /> : (
              <div className="nf-table-wrap" style={{ borderRadius: 0, boxShadow: "none", padding: 0 }}>
                <table className="nf-table">
                  <thead><tr><th style={{ width: 40 }}>#</th><th>Distributor</th><th className="is-num">Volume (QV)</th><th className="is-num">Orders</th><th /></tr></thead>
                  <tbody>{sellers.map((x, i) => { const p = people[x.repId]; const t: NoteTarget = { key: `seller:${x.repId}`, repId: x.repId, context: `${num(x.volume)} QV across ${x.orders} orders in the ${periodLabel}`, draft: `Hi ${p?.first ?? "there"}, you led the team on sales volume with ${num(x.volume)} QV across ${x.orders} ${x.orders === 1 ? "order" : "orders"} in the ${periodLabel}. Thank you for setting the pace.` }; return (
                    <tr key={x.repId}>
                      <td><span className={cx(s.rankNo, i < 3 && s.top)}>{i + 1}</span></td>
                      <td><div className="nf-row" style={{ gap: 12 }}><Avatar name={p?.name ?? x.repId} size={32} tone={p?.tone} /><div className="nf-col" style={{ gap: 0, minWidth: 0 }}><Link href={`/organization/distributors?member=${x.repId}`} className="nf-lead">{p?.name ?? x.repId}</Link><span className="nf-support">{metaLine(x.repId)}</span></div></div></td>
                      <td className="is-num">{num(x.volume)}</td>
                      <td className="is-num">{num(x.orders)}</td>
                      <td style={{ textAlign: "right" }}><NoteButton t={t} /></td>
                    </tr>
                  ); })}</tbody>
                </table>
              </div>
            )}
          </Card>

          <Card title="Top by new enrollments" sub={`Customers and distributors they brought in · ${periodLabel}`} actions={<span className={cx(s.tile, s.success)}><UsersThree size={20} /></span>} flush>
            {enrollers.length === 0 ? <Empty title="No new enrollments in this window" body="Widen the period or clear a filter." /> : (
              <div className="nf-table-wrap" style={{ borderRadius: 0, boxShadow: "none", padding: 0 }}>
                <table className="nf-table">
                  <thead><tr><th style={{ width: 40 }}>#</th><th>Distributor</th><th className="is-num">Customers</th><th className="is-num">Distributors</th><th className="is-num">Total</th><th /></tr></thead>
                  <tbody>{enrollers.map((x, i) => { const p = people[x.repId]; const total = x.customers + x.distributors; const t: NoteTarget = { key: `enroller:${x.repId}`, repId: x.repId, context: `${total} new ${total === 1 ? "person" : "people"} in the ${periodLabel}`, draft: `Hi ${p?.first ?? "there"}, ${total} new ${total === 1 ? "person" : "people"} joined through you in the ${periodLabel} — ${x.customers} ${x.customers === 1 ? "customer" : "customers"} and ${x.distributors} ${x.distributors === 1 ? "distributor" : "distributors"}. That is how a team grows. Thank you.` }; return (
                    <tr key={x.repId}>
                      <td><span className={cx(s.rankNo, i < 3 && s.top)}>{i + 1}</span></td>
                      <td><div className="nf-row" style={{ gap: 12 }}><Avatar name={p?.name ?? x.repId} size={32} tone={p?.tone} /><div className="nf-col" style={{ gap: 0, minWidth: 0 }}><Link href={`/organization/distributors?member=${x.repId}`} className="nf-lead">{p?.name ?? x.repId}</Link><span className="nf-support">{metaLine(x.repId)}</span></div></div></td>
                      <td className="is-num">{num(x.customers)}</td>
                      <td className="is-num">{num(x.distributors)}</td>
                      <td className="is-num"><strong>{num(total)}</strong></td>
                      <td style={{ textAlign: "right" }}><NoteButton t={t} /></td>
                    </tr>
                  ); })}</tbody>
                </table>
              </div>
            )}
          </Card>

          <Card title="First customer" sub={`Their very first customer placed an order · ${periodLabel}`} actions={<span className={s.tile}><ShoppingBagOpen size={20} /></span>}>
            {firstCustomer.length === 0 ? <Empty title="No first customers in this window" body="Widen the period to see more." /> : (
              <div>{firstCustomer.map((f) => { const t: NoteTarget = { key: `firstcust:${f.repId}`, repId: f.repId, context: `First customer ${f.customerName} joined ${fmtDate(f.date)}`, draft: `Hi ${people[f.repId]?.first ?? f.name.split(" ")[0]}, your first customer, ${f.customerName}, placed an order. The first one proves it works. Ready for the second?` }; return (
                <div key={f.repId} className={s.row}>
                  <Avatar name={f.name} size={40} tone={people[f.repId]?.tone} />
                  <div className={s.rowMain}><Person repId={f.repId} fallback={f.name} /><span className={s.rowMeta}>Welcomed <strong style={{ color: "var(--nf-text-subtle)" }}>{f.customerName}</strong> · {fmtDate(f.date)}</span></div>
                  <div className={s.rowSide}><Badge tone="info" dot>First customer</Badge><NoteButton t={t} /></div>
                </div>
              ); })}</div>
            )}
          </Card>

          <Card title="First distributor" sub={`Their first personally sponsored distributor · ${periodLabel}`} actions={<span className={cx(s.tile, s.accent)}><Confetti size={20} /></span>}>
            {firstDistributor.length === 0 ? <Empty title="No first distributors in this window" body="Widen the period to see more." /> : (
              <div>{firstDistributor.map((f) => { const t: NoteTarget = { key: `firstdist:${f.repId}`, repId: f.repId, context: `Sponsored ${f.recruitName} on ${fmtDate(f.date)}`, draft: `Hi ${people[f.repId]?.first ?? f.name.split(" ")[0]}, welcome ${f.recruitName} to the team. Your first personally sponsored distributor is a milestone. Let me know how I can support you both.` }; return (
                <div key={f.repId} className={s.row}>
                  <Avatar name={f.name} size={40} tone={people[f.repId]?.tone} />
                  <div className={s.rowMain}><Person repId={f.repId} fallback={f.name} /><span className={s.rowMeta}>Sponsored <strong style={{ color: "var(--nf-text-subtle)" }}>{f.recruitName}</strong> · {fmtDate(f.date)}</span></div>
                  <div className={s.rowSide}><Badge tone="purple" dot>First distributor</Badge><NoteButton t={t} /></div>
                </div>
              ); })}</div>
            )}
          </Card>
        </div>
      )}

      {/* send-a-note drawer */}
      {note?.open && (
        <>
          <div className="nf-scrim" onClick={() => setNote(null)} />
          <aside className="nf-drawer" role="dialog" aria-modal="true" aria-label="Send a note">
            <div className="nf-drawer-head" style={{ alignItems: "flex-start" }}>
              <div className="nf-row" style={{ gap: 12, alignItems: "flex-start" }}>
                <Avatar name={people[note.repId]?.name ?? "?"} size={40} tone={people[note.repId]?.tone} />
                <div className="nf-col" style={{ gap: 2 }}>
                  <h2 className="nf-modal-title">Send a note to {people[note.repId]?.first ?? "them"}</h2>
                  <span className="nf-row-meta" style={{ fontSize: 13 }}>{note.context}</span>
                </div>
              </div>
              <button type="button" className="nf-btn is-icon is-line is-sm" aria-label="Close" onClick={() => setNote(null)}><X size={18} /></button>
            </div>
            <div className="nf-drawer-body" style={{ flex: "1 1 auto" }}>
              {note.sent ? (
                <>
                  <div className="nf-alert is-success" style={{ alignItems: "flex-start" }}>
                    <CheckCircle size={20} style={{ color: "var(--nf-icon-success)", flexShrink: 0 }} />
                    <div className="nf-col" style={{ gap: 4 }}><span className="nf-alert-title">Queued (prototype)</span><span className="nf-alert-body">{people[note.repId]?.first ?? "They"} will get your note by {note.channel === "In-app" ? "in-app message" : note.channel} in a few minutes. Nothing was actually sent — this is a prototype.</span></div>
                  </div>
                  <div className="nf-alert" style={{ whiteSpace: "pre-wrap", fontSize: 13, lineHeight: 1.6 }}>{note.draft}</div>
                  <div className="nf-row" style={{ justifyContent: "flex-end" }}><button type="button" className="nf-btn is-primary" onClick={() => setNote(null)}>Done</button></div>
                </>
              ) : (
                <>
                  <div className="nf-col" style={{ gap: 8 }}>
                    <span className="nf-label">Send by</span>
                    <div className="nf-seg">{CHANNELS.map((c) => <button key={c.id} type="button" className={cx(note.channel === c.id && "is-active")} onClick={() => setNote((n) => (n ? { ...n, channel: c.id } : n))}><span className="nf-row" style={{ gap: 6 }}><c.Icon size={14} />{c.id}</span></button>)}</div>
                  </div>
                  <div className="nf-field">
                    <span className="nf-label">Your note</span>
                    <div className="nf-card" style={{ padding: 12 }}><textarea className={s.textarea} rows={6} value={note.draft} onChange={(e) => setNote((n) => (n ? { ...n, draft: e.target.value } : n))} /></div>
                    <span className="nf-helper">{note.draft.length} characters · plain and specific beats long. Say what they did, then what it means.</span>
                  </div>
                  <div className="nf-alert">
                    <CrownSimple size={18} style={{ color: "var(--nf-icon-secondary)", flexShrink: 0 }} />
                    <span className="nf-alert-body" style={{ fontSize: 12 }}>Sent as {me.name} · {me.rankName}. Recognition notes are logged like any other message and visible to compliance.</span>
                  </div>
                </>
              )}
            </div>
            {!note.sent && (
              <div className={s.drawerFoot}>
                <span className="nf-row-meta">One person · by {note.channel === "In-app" ? "in-app message" : note.channel.toLowerCase()}</span>
                <div className="nf-row" style={{ gap: 12 }}>
                  <button type="button" className="nf-btn is-line" onClick={() => setNote(null)}>Cancel</button>
                  <button type="button" className="nf-btn is-primary" disabled={note.draft.trim().length === 0} onClick={sendNote}><PaperPlaneTilt size={18} />Send note</button>
                </div>
              </div>
            )}
          </aside>
        </>
      )}

      {toast && (
        <div className={s.toast} role="status">
          <CheckCircle size={20} style={{ color: "var(--nf-icon-success)", flexShrink: 0 }} />
          <span className="nf-row-meta" style={{ flex: "1 1 auto", lineHeight: 1.5, color: "var(--nf-text-primary)" }}>{toast}</span>
          <button type="button" className="nf-btn is-icon is-text is-sm" aria-label="Dismiss" onClick={() => setToast(null)}><X size={16} /></button>
        </div>
      )}
    </main>
  );
}

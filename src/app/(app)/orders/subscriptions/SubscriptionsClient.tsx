"use client";
import { useMemo, useState } from "react";
import Link from "next/link";
import { MagnifyingGlass, ArrowsClockwise, Pause, Warning, XCircle, CalendarBlank, CheckCircle, Package, X } from "@phosphor-icons/react";
import { PageHead, Card, Metric, Money, StatusBadge, Badge, Avatar, Empty, Progress } from "@/components/ui";
import { LOYALTY_TIERS, LOYALTY_STRIKES, LOYALTY_MIN_QV } from "@/lib/data/compplan";
import type { AutoshipStatus, Loyalty } from "@/lib/data/types";
import { money, num, fmtDate, cx } from "@/lib/format";
import { Pager } from "../_shared/OrdersTable";
import s from "../_shared/orders.module.css";

export interface MyAutoship {
  id: string; sku: string; productName: string; short: string; qty: number; frequency: "Monthly" | "Bimonthly"; dayOfMonth: number;
  createdDate: string; lastDate: string | null; nextDate: string | null; status: AutoshipStatus; successfulOrders: number; qv: number; cv: number; amount: number; retail: number;
}
export interface SubRow {
  id: string; ownerId: string; ownerName: string; ownerType: "rep" | "customer"; ownerMeta: string;
  sku: string; productName: string; qty: number; frequency: "Monthly" | "Bimonthly"; status: AutoshipStatus;
  createdDate: string; lastDate: string | null; nextDate: string | null; cancelledDate: string | null; successfulOrders: number;
  qv: number; cv: number; amount: number; leg: "L" | "R" | ""; personal: boolean; market: string;
}

const STATUSES: AutoshipStatus[] = ["Active", "Paused", "Payment failed", "Cancelled"];
type SortKey = "owner" | "next" | "last" | "orders" | "amount" | "qv";

export function SubscriptionsClient({ mine, loyalty, team, today, meName }: { mine: MyAutoship | null; loyalty: Loyalty; team: SubRow[]; today: string; meName: string }) {
  const [status, setStatus] = useState<"All" | AutoshipStatus>("Active");
  const [freq, setFreq] = useState<"All" | "Monthly" | "Bimonthly">("All");
  const [who, setWho] = useState<"All" | "rep" | "customer">("All");
  const [q, setQ] = useState("");
  const [sort, setSort] = useState<{ key: SortKey; dir: "asc" | "desc" }>({ key: "next", dir: "asc" });
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);
  const [note, setNote] = useState<string | null>(null);

  const counts = useMemo(() => Object.fromEntries(STATUSES.map((st) => [st, team.filter((t) => t.status === st).length])) as Record<AutoshipStatus, number>, [team]);
  const recurringQv = useMemo(() => team.filter((t) => t.status === "Active").reduce((a, t) => a + (t.frequency === "Monthly" ? t.qv : t.qv / 2), 0), [team]);

  const filtered = useMemo(() => {
    const needle = q.trim().toLowerCase();
    const f = team.filter((t) => (status === "All" || t.status === status) && (freq === "All" || t.frequency === freq) && (who === "All" || t.ownerType === who) && (!needle || t.ownerName.toLowerCase().includes(needle) || t.productName.toLowerCase().includes(needle) || t.sku.includes(needle)));
    const dir = sort.dir === "asc" ? 1 : -1;
    return f.sort((a, b) => {
      switch (sort.key) {
        case "owner": return a.ownerName.localeCompare(b.ownerName) * dir;
        case "next": return ((a.nextDate ?? "9999") < (b.nextDate ?? "9999") ? -1 : 1) * dir;
        case "last": return ((a.lastDate ?? "") < (b.lastDate ?? "") ? -1 : 1) * dir;
        case "orders": return (a.successfulOrders - b.successfulOrders) * dir;
        case "amount": return (a.amount - b.amount) * dir;
        case "qv": return (a.qv - b.qv) * dir;
      }
    });
  }, [team, status, freq, who, q, sort]);
  const pages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const curPage = Math.min(page, pages);
  const pageRows = filtered.slice((curPage - 1) * pageSize, curPage * pageSize);
  const onSort = (k: SortKey) => { setSort((p) => (p.key === k ? { key: k, dir: p.dir === "asc" ? "desc" : "asc" } : { key: k, dir: k === "owner" || k === "next" ? "asc" : "desc" })); setPage(1); };
  const Th = ({ k, label, numeric }: { k: SortKey; label: string; numeric?: boolean }) => (
    <th className={numeric ? "is-num" : undefined}><button type="button" className={s.sortBtn} onClick={() => onSort(k)}>{label}{sort.key === k ? (sort.dir === "asc" ? " ↑" : " ↓") : ""}</button></th>
  );

  const tierIdx = LOYALTY_TIERS.findIndex((t) => t.status === loyalty.status);
  const nextTier = LOYALTY_TIERS[tierIdx + 1] ?? null;
  const progress = nextTier ? (loyalty.months - LOYALTY_TIERS[tierIdx].months) / (nextTier.months - LOYALTY_TIERS[tierIdx].months) : 1;

  return (
    <main className="nf-main is-wide">
      <PageHead title="Active Subscription Report" sub={`Your autoship and every autoship across your organization. Data as of ${fmtDate(today)}.`} actions={<Link href="/orders/new" className="nf-btn is-primary"><ArrowsClockwise size={20} /> Add to autoship</Link>} />

      {note && (
        <div className="nf-alert is-success" role="status"><CheckCircle size={20} /><div className="nf-alert-body" style={{ flex: 1 }}>{note}</div><button type="button" className="nf-btn is-text is-sm" onClick={() => setNote(null)} aria-label="Dismiss"><X size={14} /></button></div>
      )}

      {/* ── My autoship ─────────────────────────────── */}
      {mine ? (
        <Card feature title="Your autoship" sub={`Set up ${fmtDate(mine.createdDate)} · ${mine.successfulOrders} successful shipments`} actions={<StatusBadge status={mine.status} />}>
          <div className="nf-grid-2">
            <div className="nf-col" style={{ gap: 16 }}>
              <div className={s.summaryRow}>
                <span className={cx(s.thumb, s.thumb64)} aria-hidden="true"><Package size={24} /></span>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <p className={s.prodName}>{mine.productName}</p>
                  <p className={s.prodSub}>{mine.short}</p>
                  <p className={s.prodSub}>SKU {mine.sku} · Qty {mine.qty} · {num(mine.qv)} QV · {num(mine.cv)} CV</p>
                </div>
                <span className={s.prodPrice}><Money value={mine.amount} />{mine.retail > mine.amount && <span className={s.priceWas}>{money(mine.retail)}</span>}</span>
              </div>
              <div className="nf-grid-3" style={{ gap: 12 }}>
                <div className="nf-metric" style={{ padding: 16, gap: 4 }}><span className="nf-metric-label">Next order</span><span className="nf-metric-value is-md">{mine.nextDate ? fmtDate(mine.nextDate) : "—"}</span><span className="nf-row-meta">{mine.frequency} · day {mine.dayOfMonth}</span></div>
                <div className="nf-metric" style={{ padding: 16, gap: 4 }}><span className="nf-metric-label">Last order</span><span className="nf-metric-value is-md">{mine.lastDate ? fmtDate(mine.lastDate) : "—"}</span><span className="nf-row-meta">{num(mine.qv)} QV posted</span></div>
                <div className="nf-metric" style={{ padding: 16, gap: 4 }}><span className="nf-metric-label">Each order</span><span className="nf-metric-value is-md">{money(mine.amount)}</span><span className="nf-row-meta">plus shipping and tax</span></div>
              </div>
              <div className="nf-row is-wrap" style={{ gap: 8 }}>
                <button type="button" className="nf-btn is-line is-sm" onClick={() => setNote(`Your ${mine.nextDate ? fmtDate(mine.nextDate) : "next"} shipment was skipped. The following one keeps your loyalty streak only if it posts within the month (prototype).`)}>Skip next shipment</button>
                <button type="button" className="nf-btn is-line is-sm" onClick={() => setNote("Autoship date change requested. In the live back office you pick any day from 1 to 28 (prototype).")}>Change date</button>
                <Link href="/orders/new" className="nf-btn is-line is-sm">Change products</Link>
                <button type="button" className="nf-btn is-line is-sm" onClick={() => setNote("Payment method update opens a secure card form in the live back office (prototype).")}>Update payment</button>
              </div>
            </div>
            <div className="nf-col" style={{ gap: 16 }}>
              <div className="nf-row is-between">
                <div><div className="nf-section-title" style={{ fontSize: 16 }}>Loyalty status</div><div className="nf-row-meta">{loyalty.months} consecutive qualifying month{loyalty.months === 1 ? "" : "s"} · {loyalty.strikes} of {LOYALTY_STRIKES} strikes used</div></div>
                <Badge tone={loyalty.status === "Platinum" ? "purple" : loyalty.status === "Gold" ? "warning" : loyalty.status === "Silver" ? "info" : loyalty.status === "Bronze" ? "success" : "neutral"} dot>{loyalty.status}</Badge>
              </div>
              <Progress value={progress} tone="success" />
              <div className="nf-row-meta">{nextTier ? `${loyalty.monthsToNext} more qualifying month${loyalty.monthsToNext === 1 ? "" : "s"} to ${nextTier.status}` : "You hold the highest loyalty status"} · a qualifying order carries more than {LOYALTY_MIN_QV} QV · year resets {fmtDate(loyalty.resetDate)}</div>
              <div className={s.ladder}>
                {LOYALTY_TIERS.map((t, i) => (
                  <div key={t.status} className={cx(s.rung, i < tierIdx && s.reached, i === tierIdx && s.current)}>
                    <span className={s.rungName}>{t.status}</span>
                    <span className={s.rungMonths}>{t.months === 0 ? "Start" : `${t.months} months`}</span>
                    <span className={s.rungPerk}>{t.perks[0]}</span>
                  </div>
                ))}
              </div>
              <div className="nf-row-meta">Your {loyalty.status} perks: {LOYALTY_TIERS[tierIdx].perks.join(" · ")}</div>
            </div>
          </div>
        </Card>
      ) : (
        <Card feature><Empty icon={<ArrowsClockwise size={24} />} title={`${meName}, you have no autoship yet`} body="Autoship keeps you Active every month and builds loyalty status." action={<Link href="/orders/new" className="nf-btn is-primary">Set up autoship</Link>} /></Card>
      )}

      {/* ── Team autoships ──────────────────────────── */}
      <div className="nf-grid-4">
        <Metric label="Active" value={num(counts.Active)} icon={<ArrowsClockwise size={20} />} sub={`${num(Math.round(recurringQv))} QV recurring per month`} />
        <Metric label="Paused" value={num(counts.Paused)} icon={<Pause size={20} />} sub="resume to keep volume" />
        <Metric label="Payment failed" value={num(counts["Payment failed"])} icon={<Warning size={20} />} sub="needs a new card" />
        <Metric label="Cancelled" value={num(counts.Cancelled)} icon={<XCircle size={20} />} sub="in the trailing history" />
      </div>

      <div className={s.filters}>
        <div className="nf-pills" role="tablist" aria-label="Autoship status">
          {(["All", ...STATUSES] as const).map((st) => <button key={st} type="button" role="tab" aria-selected={status === st} className={cx("nf-pill", status === st && "is-active")} onClick={() => { setStatus(st); setPage(1); }}>{st} <span style={{ opacity: .7 }}>{num(st === "All" ? team.length : counts[st])}</span></button>)}
        </div>
        <select className="nf-input is-sm" value={freq} onChange={(e) => { setFreq(e.target.value as typeof freq); setPage(1); }} aria-label="Frequency"><option value="All">Any frequency</option><option value="Monthly">Monthly</option><option value="Bimonthly">Bimonthly</option></select>
        <select className="nf-input is-sm" value={who} onChange={(e) => { setWho(e.target.value as typeof who); setPage(1); }} aria-label="Owner type"><option value="All">Distributors and customers</option><option value="rep">Distributors</option><option value="customer">Customers</option></select>
        <label className="nf-search" style={{ width: 260, height: 32 }}><MagnifyingGlass size={16} /><input placeholder="Name, product or SKU" value={q} onChange={(e) => { setQ(e.target.value); setPage(1); }} aria-label="Search autoships" /></label>
      </div>

      <Card flush title="Team autoships" sub={`${num(filtered.length)} subscriptions`}>
        <div className="nf-table-wrap" style={{ borderRadius: 0, boxShadow: "none", marginTop: 16 }}>
          {filtered.length === 0 ? <Empty icon={<CalendarBlank size={24} />} title="No autoships match" body="Try another status or frequency." /> : (
            <table className="nf-table">
              <thead><tr><Th k="owner" label="Owner" /><th>Product</th><th>Frequency</th><th>Status</th><Th k="last" label="Last order" /><Th k="next" label="Next order" /><Th k="orders" label="Successful" numeric /><Th k="qv" label="QV / order" numeric /><Th k="amount" label="Amount" numeric /></tr></thead>
              <tbody>
                {pageRows.map((t) => (
                  <tr key={t.id}>
                    <td><span className={s.cellProd}><Avatar name={t.ownerName} size={24} /><span className="nm"><Link href={t.ownerType === "rep" ? `/organization/distributors?member=${t.ownerId}` : `/organization/customers?customer=${t.ownerId}`} className="nf-lead" style={{ color: "var(--nf-text-primary)" }}>{t.ownerName}</Link><span className="nf-support">{t.ownerMeta}</span></span></span></td>
                    <td><span className="nf-lead">{t.productName}</span><span className="nf-support">SKU {t.sku} · Qty {t.qty}</span></td>
                    <td>{t.frequency}</td>
                    <td><StatusBadge status={t.status} /></td>
                    <td>{t.lastDate ? <><span>{fmtDate(t.lastDate)}</span><span className="nf-support">{num(t.qv)} QV</span></> : <span className="nf-muted nf-regular">—</span>}</td>
                    <td>{t.status === "Cancelled" ? <><span className="nf-muted">Cancelled</span><span className="nf-support">{t.cancelledDate ? fmtDate(t.cancelledDate) : ""}</span></> : t.nextDate ? <><span>{fmtDate(t.nextDate)}</span><span className="nf-support">{t.status === "Active" ? `${num(t.qv)} QV` : t.status === "Paused" ? "on hold" : "retry pending"}</span></> : "—"}</td>
                    <td className="is-num">{num(t.successfulOrders)}</td>
                    <td className="is-num">{num(t.qv)}</td>
                    <td className="is-num nf-lead"><Money value={t.amount} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
        {filtered.length > 0 && <Pager total={filtered.length} page={curPage} pageSize={pageSize} onPage={setPage} onPageSize={(n) => { setPageSize(n); setPage(1); }} />}
      </Card>
    </main>
  );
}

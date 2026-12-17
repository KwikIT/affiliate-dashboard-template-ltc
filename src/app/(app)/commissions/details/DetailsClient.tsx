"use client";
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ArrowDown, ArrowRight, ArrowUp, ArrowsDownUp, ArrowSquareOut, DownloadSimple, MagnifyingGlass, Receipt, X } from "@phosphor-icons/react";
import { PageHead, Card, Badge, StatusBadge, Money, Metric, Empty } from "@/components/ui";
import { money, num, pct, fmtDate, fmtDateTime, cx } from "@/lib/format";
import { BONUS_TYPES } from "@/lib/data/compplan";
import type { CommissionDetail, PeriodStatus } from "@/lib/data/types";
import { CommissionTabs, type CommissionTab } from "../CommissionTabs";
import { Note, useNote } from "../Note";
import { Pager } from "../Pager";
import { compare, moneyKind, type PeriodOption, type SortDir } from "../shared";
import styles from "../commissions.module.css";

export interface DetailRow extends CommissionDetail {
  href: string | null;
  sourceMeta: string | null;
  periodLabel: string;
  periodStatus: PeriodStatus;
  periodKind: "weekly" | "monthly";
}

export interface DetailsClientProps {
  rows: DetailRow[];
  periods: PeriodOption[];
  rowCount: Record<string, number>;
  initialPeriod?: string;
  initialBonus?: string;
  lastUpdated: string;
  counts: Partial<Record<CommissionTab, number>>;
}

type SortKey = "date" | "periodId" | "bonusName" | "sourceName" | "level" | "description" | "volume" | "pct" | "amount";
const COLS: { key: SortKey; label: string; num?: boolean }[] = [
  { key: "date", label: "Date" },
  { key: "periodId", label: "Period" },
  { key: "bonusName", label: "Bonus" },
  { key: "sourceName", label: "Source" },
  { key: "level", label: "Level", num: true },
  { key: "description", label: "Description" },
  { key: "volume", label: "Volume", num: true },
  { key: "pct", label: "%", num: true },
  { key: "amount", label: "Amount", num: true },
];
const PAGE_SIZES = [25, 50, 100];
const BONUS_ORDER: string[] = [...BONUS_TYPES.map((b) => b.key), "clawback", "fee"];

const fmtVolume = (v: number | null) => (v == null ? "—" : num(v, Number.isInteger(v) ? 0 : 2));
const fmtPct = (v: number | null) => (v == null ? "—" : pct(v, Number.isInteger(Math.round(v * 1000) / 10) ? 0 : 1));
const amountKind = (r: DetailRow) => (r.amount < 0 ? "refund" : moneyKind(r.amount, r.periodStatus));

function SortHead({ col, sort, onSort }: { col: (typeof COLS)[number]; sort: { key: SortKey; dir: SortDir }; onSort: (k: SortKey) => void }) {
  const active = sort.key === col.key;
  return (
    <th className={col.num ? "is-num" : undefined} aria-sort={active ? (sort.dir === "asc" ? "ascending" : "descending") : "none"}>
      <button type="button" className={cx(styles.sortBtn, active && styles.isActive)} onClick={() => onSort(col.key)} style={col.num ? { flexDirection: "row-reverse" } : undefined}>
        {col.label}
        {active ? (sort.dir === "asc" ? <ArrowUp size={13} /> : <ArrowDown size={13} />) : <ArrowsDownUp size={13} />}
      </button>
    </th>
  );
}

export function DetailsClient({ rows, periods, rowCount, initialPeriod, initialBonus, lastUpdated, counts }: DetailsClientProps) {
  const { note, notify, dismiss } = useNote();
  const [period, setPeriod] = useState<string>(initialPeriod ?? "all");
  const [bonus, setBonus] = useState<string>(initialBonus ?? "all");
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<{ key: SortKey; dir: SortDir }>({ key: "date", dir: "desc" });
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(PAGE_SIZES[0]);
  const [openId, setOpenId] = useState<string | null>(null);

  const bonusOptions = useMemo(() => {
    const seen = new Map<string, string>();
    for (const r of rows) if (!seen.has(r.bonusKey)) seen.set(r.bonusKey, r.bonusName);
    return [...seen.entries()].sort((a, b) => BONUS_ORDER.indexOf(a[0]) - BONUS_ORDER.indexOf(b[0]));
  }, [rows]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const out = rows.filter((r) =>
      (period === "all" || r.periodId === period) &&
      (bonus === "all" || r.bonusKey === bonus) &&
      (!q || r.sourceName.toLowerCase().includes(q) || r.description.toLowerCase().includes(q) || r.bonusName.toLowerCase().includes(q)));
    const dir = sort.dir === "asc" ? 1 : -1;
    out.sort((a, b) => {
      let c: number;
      if (sort.key === "periodId") c = compare(a.date, b.date) || compare(a.periodId, b.periodId);
      else c = compare(a[sort.key], b[sort.key]);
      if (c === 0) c = compare(a.date, b.date) || compare(a.id, b.id);
      return c * dir;
    });
    return out;
  }, [rows, period, bonus, query, sort]);

  const pages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const curPage = Math.min(page, pages);
  const slice = filtered.slice((curPage - 1) * pageSize, curPage * pageSize);
  const credits = filtered.reduce((a, r) => a + (r.amount > 0 ? r.amount : 0), 0);
  const debits = filtered.reduce((a, r) => a + (r.amount < 0 ? r.amount : 0), 0);
  const net = Math.round((credits + debits) * 100) / 100;
  const open = openId ? rows.find((r) => r.id === openId) ?? null : null;
  const openRule = open ? BONUS_TYPES.find((b) => b.key === open.bonusKey) : undefined;

  const onSort = (key: SortKey) => { setSort((s) => (s.key === key ? { key, dir: s.dir === "asc" ? "desc" : "asc" } : { key, dir: key === "sourceName" || key === "bonusName" || key === "description" ? "asc" : "desc" })); setPage(1); };
  const reset = () => { setPeriod("all"); setBonus("all"); setQuery(""); setPage(1); };
  const filtering = period !== "all" || bonus !== "all" || query.trim() !== "";

  useEffect(() => {
    if (!openId) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setOpenId(null); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [openId]);

  const weekly = periods.filter((p) => p.kind === "weekly" && (rowCount[p.id] ?? 0) > 0);
  const monthlyOpts = periods.filter((p) => p.kind === "monthly" && (rowCount[p.id] ?? 0) > 0);
  const selPeriod = periods.find((p) => p.id === period);

  return (
    <main className="nf-main is-wide">
      <PageHead
        title="Commission Details"
        sub={<span style={{ fontVariantNumeric: "tabular-nums" }}>Every bonus line behind your weekly and monthly payouts · last updated {fmtDateTime(lastUpdated)}</span>}
        actions={<button type="button" className="nf-btn is-line" onClick={() => notify("Export queued", `We will email you a CSV of ${num(filtered.length)} rows when it is ready.`)}><DownloadSimple size={20} />Export</button>}
      />

      <CommissionTabs active="details" counts={counts} />

      <div className={styles.stack}>
        <div className="nf-grid-3">
          <Metric label="Credits" value={<Money value={credits} kind="credit" />} sub={`${num(filtered.filter((r) => r.amount > 0).length)} rows`} />
          <Metric label="Clawbacks and fees" value={<Money value={debits} kind={debits < 0 ? "refund" : "pending"} />} sub={`${num(filtered.filter((r) => r.amount < 0).length)} rows`} />
          <Metric label="Net" value={money(net)} sub={filtering ? "Filtered rows" : "All rows"} />
        </div>

        <Card title="Commissions details" sub={selPeriod ? `${selPeriod.label} · ${selPeriod.status}` : `${num(rows.length)} rows across ${num(weekly.length)} weekly and ${num(monthlyOpts.length)} monthly periods`}>
          <div className={styles.toolbar}>
            <div className={cx(styles.searchBox, styles.toolbarGrow)}>
              <MagnifyingGlass size={20} />
              <input className="nf-input" placeholder="Search by source or description" value={query} onChange={(e) => { setQuery(e.target.value); setPage(1); }} aria-label="Search commission details" />
              {query && <button type="button" className={styles.searchClear} onClick={() => setQuery("")} aria-label="Clear search"><X size={16} /></button>}
            </div>
            <select className="nf-input" style={{ width: "auto", maxWidth: "100%" }} value={period} onChange={(e) => { setPeriod(e.target.value); setPage(1); }} aria-label="Period">
              <option value="all">All periods</option>
              <optgroup label="Weekly">
                {weekly.map((p) => <option key={p.id} value={p.id}>{p.label} · {p.status} ({rowCount[p.id]})</option>)}
              </optgroup>
              <optgroup label="Monthly">
                {monthlyOpts.map((p) => <option key={p.id} value={p.id}>{p.label} · {p.status} ({rowCount[p.id]})</option>)}
              </optgroup>
            </select>
            <select className="nf-input" style={{ width: "auto" }} value={bonus} onChange={(e) => { setBonus(e.target.value); setPage(1); }} aria-label="Bonus type">
              <option value="all">All bonus types</option>
              {bonusOptions.map(([k, name]) => <option key={k} value={k}>{name}</option>)}
            </select>
            {filtering && <button type="button" className="nf-btn is-text" onClick={reset}>Clear filters</button>}
          </div>

          {filtered.length === 0 ? (
            <Empty icon={<Receipt size={24} />} title="Nothing matches that" body="Try another period or bonus type, or clear the filters to see every row." action={<button type="button" className="nf-btn is-primary" onClick={reset}>Clear filters</button>} />
          ) : (
            <>
              <div className={cx(styles.tableOnly, "nf-col")} style={{ gap: 0 }}>
              <div className="nf-table-wrap">
                <table className={cx("nf-table", styles.wideTable)}>
                  <thead>
                    <tr>{COLS.map((c) => <SortHead key={c.key} col={c} sort={sort} onSort={onSort} />)}</tr>
                  </thead>
                  <tbody>
                    {slice.map((r) => (
                      <tr key={r.id} className={cx(styles.clickRow, openId === r.id && "is-selected")} onClick={() => setOpenId(r.id)}>
                        <td className={cx(styles.nowrap, "nf-regular")} style={{ fontVariantNumeric: "tabular-nums" }}>{fmtDate(r.date)}</td>
                        <td className={styles.nowrap}><span className="nf-lead">{r.periodLabel}</span><span className="nf-support">{r.periodKind === "weekly" ? "Weekly" : "Monthly"} · {r.periodStatus}</span></td>
                        <td className={styles.nowrap}>{r.bonusName}</td>
                        <td className={styles.nowrap}>
                          {r.href ? <Link href={r.href} onClick={(e) => e.stopPropagation()}>{r.sourceName}</Link> : <span className="nf-lead">{r.sourceName}</span>}
                          {r.sourceMeta && <span className={cx("nf-support", styles.ellipsis)} style={{ maxWidth: 220 }}>{r.sourceMeta}</span>}
                        </td>
                        <td className="is-num">{r.level ?? <span className="nf-muted">—</span>}</td>
                        <td><span className={styles.ellipsis} title={r.description}>{r.description}</span></td>
                        <td className="is-num">{fmtVolume(r.volume)}</td>
                        <td className="is-num">{fmtPct(r.pct)}</td>
                        <td className="is-num"><Money value={r.amount} kind={amountKind(r)} /></td>
                      </tr>
                    ))}
                    <tr className={styles.totalsRow}>
                      <td colSpan={8}>Total · {num(filtered.length)} row{filtered.length === 1 ? "" : "s"}{filtering ? " (filtered)" : ""}{slice.length < filtered.length ? ` · showing ${num(slice.length)}` : ""}</td>
                      <td className="is-num"><Money value={net} kind={net < 0 ? "refund" : "credit"} /></td>
                    </tr>
                  </tbody>
                </table>
              </div>
              <Pager page={curPage} pageSize={pageSize} total={filtered.length} sizes={PAGE_SIZES} onPage={setPage} onPageSize={(n) => { setPageSize(n); setPage(1); }} noun="rows" />
              </div>

              {/* phone layout */}
              <div className={styles.cardList}>
                {slice.map((r) => (
                  <button key={r.id} type="button" className={cx(styles.rowCard, openId === r.id && styles.isSelected)} onClick={() => setOpenId(r.id)}>
                    <div className={styles.rowCardHead}>
                      <span className="nf-col" style={{ gap: 4, minWidth: 0 }}>
                        <span className={styles.rowCardTitle}>{r.bonusName}</span>
                        <span className={styles.rowCardMeta}>{fmtDate(r.date)} · {r.periodLabel}</span>
                      </span>
                      <span className={styles.rowCardAmount}><Money value={r.amount} kind={amountKind(r)} /></span>
                    </div>
                    <div className={styles.kv}>
                      <div className={styles.kvRow}><span className={styles.kvLabel}>Source</span><span className={styles.kvValue}>{r.sourceName}{r.level != null && <span className="nf-muted nf-regular"> · L{r.level}</span>}</span></div>
                      <div className={styles.kvRow}><span className={styles.kvLabel} style={{ flex: 1, minWidth: 0 }}>Description</span><span className={cx(styles.kvValue, styles.ellipsis)} style={{ maxWidth: "60%" }}>{r.description}</span></div>
                      <div className={styles.kvRow}><span className={styles.kvLabel}>Volume · %</span><span className={styles.kvValue}>{fmtVolume(r.volume)} · {fmtPct(r.pct)}</span></div>
                    </div>
                  </button>
                ))}
                <div className={styles.rowCard} style={{ cursor: "default" }}>
                  <div className={styles.rowCardHead}><span className={styles.rowCardTitle}>Total · {num(filtered.length)} rows</span><span className={styles.rowCardAmount}><Money value={net} kind={net < 0 ? "refund" : "credit"} /></span></div>
                </div>
                <Pager page={curPage} pageSize={pageSize} total={filtered.length} sizes={PAGE_SIZES} onPage={setPage} onPageSize={(n) => { setPageSize(n); setPage(1); }} noun="rows" />
              </div>
            </>
          )}
        </Card>
      </div>

      {open && (
        <>
          <button type="button" className={styles.scrim} onClick={() => setOpenId(null)} aria-label="Close" />
          <aside className="nf-drawer" role="dialog" aria-modal="true" aria-labelledby="detail-title">
            <div className="nf-drawer-head">
              <div className="nf-col" style={{ gap: 4, minWidth: 0 }}>
                <h2 id="detail-title" className="nf-card-title">{open.bonusName}</h2>
                <div className="nf-row nf-sm nf-muted" style={{ gap: 8 }}><StatusBadge status={open.periodStatus} /><span>{open.periodLabel}</span></div>
              </div>
              <button type="button" className="nf-btn is-line is-icon" onClick={() => setOpenId(null)} aria-label="Close"><X size={20} /></button>
            </div>
            <div className="nf-drawer-body">
              <div className="nf-col" style={{ gap: 4 }}>
                <span className="nf-sm nf-muted">{open.amount < 0 ? "Deducted" : open.periodStatus === "Paid" ? "Paid" : open.periodStatus === "Committed" ? "Committed" : "Projected"}</span>
                <span className={styles.drawerAmount}><Money value={open.amount} kind={amountKind(open)} /></span>
                <span className="nf-sm nf-subtle nf-regular">{open.description}</span>
              </div>
              <dl className="nf-kv">
                <dt>Date</dt><dd>{fmtDate(open.date)}</dd>
                <dt>Period</dt><dd>{open.periodLabel}</dd>
                <dt>Source</dt><dd style={{ textAlign: "right" }}>{open.sourceName}{open.sourceMeta && <span className="nf-support" style={{ display: "block", fontWeight: 400, color: "var(--nf-text-contrast)" }}>{open.sourceMeta}</span>}</dd>
                <dt>Sponsorship level</dt><dd>{open.level ?? "—"}</dd>
                <dt>Volume</dt><dd>{fmtVolume(open.volume)}</dd>
                <dt>Rate</dt><dd>{fmtPct(open.pct)}</dd>
                {openRule && <><dt>Paid</dt><dd>{openRule.period}</dd><dt>Tree</dt><dd>{openRule.tree}</dd><dt>Clawback on returns</dt><dd>{openRule.clawback ? "Yes" : "No"}</dd></>}
                <dt>Reference</dt><dd style={{ fontWeight: 400, color: "var(--nf-text-contrast)" }}>{open.id}</dd>
              </dl>
              <div className="nf-col" style={{ gap: 8 }}>
                {open.href && (
                  <Link href={open.href} className="nf-btn is-primary" style={{ justifyContent: "space-between" }}>
                    {open.sourceType === "rep" ? "Open distributor" : open.sourceType === "customer" ? "Open customer" : "Open order"}<ArrowSquareOut size={20} />
                  </Link>
                )}
                {open.periodKind === "weekly" && (
                  <Link href={`/commissions?period=${open.periodId}`} className="nf-btn is-line" style={{ justifyContent: "space-between" }}>Period summary<ArrowRight size={20} /></Link>
                )}
                <button type="button" className="nf-btn is-line" style={{ justifyContent: "space-between" }} onClick={() => { setPeriod(open.periodId); setBonus(open.bonusKey); setPage(1); setOpenId(null); }}>
                  Show all {open.bonusName} rows for this period<Badge tone="brand">{num(rows.filter((r) => r.periodId === open.periodId && r.bonusKey === open.bonusKey).length)}</Badge>
                </button>
              </div>
            </div>
          </aside>
        </>
      )}

      <Note note={note} onClose={dismiss} />
    </main>
  );
}

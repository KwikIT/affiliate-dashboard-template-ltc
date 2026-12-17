"use client";
import { useMemo, useState } from "react";
import { ArrowDown, ArrowUp, ArrowsDownUp, FileXls, MagnifyingGlass, X } from "@phosphor-icons/react";
import { PageHead, Card, Badge, Empty, type Tone } from "@/components/ui";
import { num, fmtDate, fmtRange, fmtDateTime, cx } from "@/lib/format";
import { RANKS, ACTIVE_PVQ, TEAM_COMM_PVQ_COACH, CYCLE_STRONG, CYCLE_WEAK, CARRYOVER_CAP } from "@/lib/data/compplan";
import type { VolumeRecord } from "@/lib/data/types";
import { CommissionTabs, type CommissionTab } from "../CommissionTabs";
import { Note, useNote } from "../Note";
import { Pager } from "../Pager";
import { compare, type SortDir } from "../shared";
import styles from "../commissions.module.css";

export interface VolumesClientProps {
  rows: VolumeRecord[];
  lastUpdated: string;
  counts: Partial<Record<CommissionTab, number>>;
}

type Kind = "All" | VolumeRecord["kind"];
type SortKey = "description" | "start" | "end" | "updated" | "pv" | "lv" | "rv";
const COLS: { key: SortKey; label: string; num?: boolean }[] = [
  { key: "description", label: "Description" },
  { key: "start", label: "Start date" },
  { key: "end", label: "End date" },
  { key: "updated", label: "Last updated" },
  { key: "pv", label: "Total PV", num: true },
  { key: "lv", label: "LV", num: true },
  { key: "rv", label: "RV", num: true },
];
const KINDS: Kind[] = ["All", "Week", "Qualification", "Genealogy"];
const KIND_TONE: Record<VolumeRecord["kind"], Tone> = { Week: "neutral", Qualification: "info", Genealogy: "purple" };
const PAGE_SIZES = [10, 25, 50];

const Vol = ({ value, accent }: { value: number; accent?: boolean }) => (
  <span className="nf-tabular" style={{ fontVariantNumeric: "tabular-nums", color: value === 0 ? "var(--nf-text-disabled)" : value < 0 ? "var(--nf-text-danger)" : accent ? "var(--nf-text-info)" : undefined }}>
    {value < 0 ? "−" : ""}{num(Math.abs(value), Number.isInteger(value) ? 0 : 2)}
  </span>
);

function Stat({ label, value, accent }: { label: string; value: number; accent?: boolean }) {
  return <div className={styles.stat}><span className={styles.statLabel}>{label}</span><span className={styles.statValue}><Vol value={value} accent={accent} /></span></div>;
}

export function VolumesClient({ rows, lastUpdated, counts }: VolumesClientProps) {
  const { note, notify, dismiss } = useNote();
  const [kind, setKind] = useState<Kind>("All");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<{ key: SortKey; dir: SortDir }>({ key: "end", dir: "desc" });
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(PAGE_SIZES[0]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const out = rows.filter((r) =>
      (kind === "All" || r.kind === kind) &&
      (!from || r.end >= from) &&
      (!to || r.start <= to) &&
      (!q || r.description.toLowerCase().includes(q) || fmtDate(r.start).toLowerCase().includes(q) || fmtDate(r.end).toLowerCase().includes(q)));
    const dir = sort.dir === "asc" ? 1 : -1;
    out.sort((a, b) => (compare(a[sort.key], b[sort.key]) || compare(a.updated, b.updated) || compare(a.id, b.id)) * dir);
    return out;
  }, [rows, kind, from, to, query, sort]);

  const pages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const curPage = Math.min(page, pages);
  const slice = filtered.slice((curPage - 1) * pageSize, curPage * pageSize);
  const filtering = kind !== "All" || Boolean(from) || Boolean(to) || query.trim() !== "";
  const reset = () => { setKind("All"); setFrom(""); setTo(""); setQuery(""); setPage(1); };
  const onSort = (key: SortKey) => { setSort((s) => (s.key === key ? { key, dir: s.dir === "asc" ? "desc" : "asc" } : { key, dir: key === "description" ? "asc" : "desc" })); setPage(1); };

  const latestQual = rows.filter((r) => r.kind === "Qualification").sort((a, b) => compare(b.end, a.end))[0];
  const latestWeek = rows.filter((r) => r.kind === "Week").sort((a, b) => compare(b.end, a.end))[0];
  const thresholds = RANKS.filter((r) => r.wklq > 0 && r.idx <= 7).map((r) => `${r.name} ${num(r.wklq)}`).join(" · ");

  return (
    <main className="nf-main is-wide">
      <PageHead
        title="Volume Totals"
        sub={<span style={{ fontVariantNumeric: "tabular-nums" }}>Every qualification window and week record on file · {num(rows.length)} records · last updated {fmtDateTime(lastUpdated)}</span>}
        actions={<button type="button" className="nf-btn is-primary" onClick={() => notify("Report started", "Your Order Drafts Report is being generated and will download shortly.")}><FileXls size={20} />Order Drafts Report</button>}
      />

      <CommissionTabs active="volumes" counts={counts} />

      <div className={styles.stack}>
        {(latestQual || latestWeek) && (
          <div className={styles.oneOne}>
            {latestQual && (
              <Card title="Current qualification window" sub={`${fmtRange(latestQual.start, latestQual.end)} · updated ${fmtDateTime(latestQual.updated)}`}>
                <div className={styles.statGrid}><Stat label="PV-Q" value={latestQual.pv} /><Stat label="LV-Q" value={latestQual.lv} accent /><Stat label="RV-Q" value={latestQual.rv} accent /></div>
                <span className="nf-sm nf-muted nf-regular">Rolling five weeks. PV-Q of {num(ACTIVE_PVQ)} or more keeps you Active; the lesser of LV-Q and RV-Q plus your CV-Q is your WKL-Q.</span>
              </Card>
            )}
            {latestWeek && (
              <Card title="Current week" sub={`${fmtRange(latestWeek.start, latestWeek.end)} · updated ${fmtDateTime(latestWeek.updated)}`}>
                <div className={styles.statGrid}><Stat label="PV" value={latestWeek.pv} /><Stat label="LV" value={latestWeek.lv} accent /><Stat label="RV" value={latestWeek.rv} accent /></div>
                <span className="nf-sm nf-muted nf-regular">Commissionable volume this Saturday–Friday week. Left and right CV plus carryover drive Team Commission cycles.</span>
              </Card>
            )}
          </div>
        )}

        <Card title="Volume" sub="Week, qualification and genealogy records, newest first">
          <div className={styles.toolbar}>
            <div className={cx(styles.searchBox, styles.toolbarGrow)}>
              <MagnifyingGlass size={20} />
              <input className="nf-input" placeholder="Search description or date" value={query} onChange={(e) => { setQuery(e.target.value); setPage(1); }} aria-label="Search volume records" />
              {query && <button type="button" className={styles.searchClear} onClick={() => setQuery("")} aria-label="Clear search"><X size={16} /></button>}
            </div>
            <div className="nf-pills" role="group" aria-label="Record kind">
              {KINDS.map((k) => <button key={k} type="button" className={cx("nf-pill", kind === k && "is-active")} onClick={() => { setKind(k); setPage(1); }} aria-pressed={kind === k}>{k}</button>)}
            </div>
            <div className={styles.dateRange}>
              <input type="date" className="nf-input" value={from} max={to || undefined} onChange={(e) => { setFrom(e.target.value); setPage(1); }} aria-label="From date" />
              <span className="nf-sm nf-muted">to</span>
              <input type="date" className="nf-input" value={to} min={from || undefined} onChange={(e) => { setTo(e.target.value); setPage(1); }} aria-label="To date" />
            </div>
            {filtering && <button type="button" className="nf-btn is-text" onClick={reset}>Clear filters</button>}
          </div>

          {filtered.length === 0 ? (
            <Empty icon={<MagnifyingGlass size={24} />} title="Nothing matches that" body="Try a week date, widen the date range, or clear the filters to see every record." action={<button type="button" className="nf-btn is-primary" onClick={reset}>Clear filters</button>} />
          ) : (
            <>
              <div className={cx(styles.tableOnly, "nf-col")} style={{ gap: 0 }}>
              <div className="nf-table-wrap">
                <table className={cx("nf-table", styles.midTable)}>
                  <thead>
                    <tr>
                      {COLS.map((c) => {
                        const active = sort.key === c.key;
                        return (
                          <th key={c.key} className={c.num ? "is-num" : undefined} aria-sort={active ? (sort.dir === "asc" ? "ascending" : "descending") : "none"}>
                            <button type="button" className={cx(styles.sortBtn, active && styles.isActive)} onClick={() => onSort(c.key)} style={c.num ? { flexDirection: "row-reverse" } : undefined}>
                              {c.label}{active ? (sort.dir === "asc" ? <ArrowUp size={13} /> : <ArrowDown size={13} />) : <ArrowsDownUp size={13} />}
                            </button>
                          </th>
                        );
                      })}
                    </tr>
                  </thead>
                  <tbody>
                    {slice.map((r) => (
                      <tr key={r.id}>
                        <td className={styles.nowrap}><span className="nf-row" style={{ gap: 10 }}><Badge tone={KIND_TONE[r.kind]}>{r.kind}</Badge><span className="nf-lead">{r.description}</span></span></td>
                        <td className={styles.nowrap} style={{ fontVariantNumeric: "tabular-nums" }}>{fmtDate(r.start)}</td>
                        <td className={styles.nowrap} style={{ fontVariantNumeric: "tabular-nums" }}>{fmtDate(r.end)}</td>
                        <td className={cx(styles.nowrap, "nf-regular nf-muted")} style={{ fontVariantNumeric: "tabular-nums" }}>{fmtDateTime(r.updated)}</td>
                        <td className="is-num"><Vol value={r.pv} /></td>
                        <td className="is-num"><Vol value={r.lv} accent /></td>
                        <td className="is-num"><Vol value={r.rv} accent /></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <Pager page={curPage} pageSize={pageSize} total={filtered.length} sizes={PAGE_SIZES} onPage={setPage} onPageSize={(n) => { setPageSize(n); setPage(1); }} noun="records" />
              </div>

              {/* phone layout */}
              <div className={styles.cardList}>
                {slice.map((r) => (
                  <div key={r.id} className={styles.rowCard} style={{ cursor: "default" }}>
                    <span className="nf-col" style={{ gap: 5, alignItems: "flex-start" }}>
                      <Badge tone={KIND_TONE[r.kind]}>{r.kind}</Badge>
                      <span className={styles.rowCardTitle}>{r.description}</span>
                      <span className={styles.rowCardMeta}>{fmtRange(r.start, r.end)} · updated {fmtDateTime(r.updated)}</span>
                    </span>
                    <div className={styles.statGrid}><Stat label="Total PV" value={r.pv} /><Stat label="LV" value={r.lv} accent /><Stat label="RV" value={r.rv} accent /></div>
                  </div>
                ))}
                <Pager page={curPage} pageSize={pageSize} total={filtered.length} sizes={PAGE_SIZES} onPage={setPage} onPageSize={(n) => { setPageSize(n); setPage(1); }} noun="records" />
              </div>
            </>
          )}
        </Card>

        <Card title="How to read these volumes" sub="Definitions from the New U Life compensation plan">
          <div className={styles.explainGrid}>
            <div className={styles.explain}>
              <span className={styles.explainTitle}>PV-Q</span>
              <span className={styles.explainBody}>Personal qualifying volume: QV from your own orders and your personally sponsored customers' orders over the rolling five-week qualification window. {num(ACTIVE_PVQ)} PV-Q or more makes you Active. Coach and above need {num(TEAM_COMM_PVQ_COACH)} PV-Q to earn Team Commissions.</span>
            </div>
            <div className={styles.explain}>
              <span className={styles.explainTitle}>LV-Q / RV-Q</span>
              <span className={styles.explainBody}>Qualifying volume banked in your left and right placement legs over the same five-week window. Week records show the commissionable volume (CV) for a single Saturday–Friday period instead.</span>
            </div>
            <div className={styles.explain}>
              <span className={styles.explainTitle}>WKL-Q</span>
              <span className={styles.explainBody}>Weak-leg qualifying volume: the lesser of LV-Q and RV-Q plus your CV-Q. It sets your paid-as rank each week — {thresholds}.</span>
            </div>
            <div className={styles.explain}>
              <span className={styles.explainTitle}>Week volume and cycles</span>
              <span className={styles.explainBody}>Left and right CV for the week, plus carryover, pay Team Commissions in cycles of {num(CYCLE_STRONG)} BCV on the strong leg and {num(CYCLE_WEAK)} on the weak leg. Unused volume carries over, up to {num(CARRYOVER_CAP)} BCV per leg. The genealogy record is the week snapshot used by the Genealogy Report.</span>
            </div>
          </div>
        </Card>
      </div>

      <Note note={note} onClose={dismiss} />
    </main>
  );
}

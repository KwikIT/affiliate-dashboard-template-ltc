"use client";
/** Client helpers shared by Distributor Groups and Customer Groups (both routes import from here). */
import { useCallback, useEffect, useState, type ReactNode } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { CaretDoubleLeft, CaretDoubleRight, CaretDown, CaretLeft, CaretRight, CaretUp, CaretUpDown, Check as CheckIcon, CheckCircle, ChatCircleText, DeviceMobile, Envelope, Minus, NotePencil, Package, PaperPlaneTilt, Phone, Sparkle, Trophy, X } from "@phosphor-icons/react";
import { cx, fmtDate, num } from "@/lib/format";
import s from "./groups.module.css";

/* ───────── URL state ───────── */
export function useUrlState() {
  const sp = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const href = useCallback((patch: Record<string, string | null | undefined>) => {
    const p = new URLSearchParams(sp.toString());
    for (const [k, v] of Object.entries(patch)) { if (v == null || v === "") p.delete(k); else p.set(k, v); }
    const qs = p.toString();
    return qs ? `${pathname}?${qs}` : pathname;
  }, [sp, pathname]);
  const replace = useCallback((patch: Record<string, string | null | undefined>, opts: { scroll?: boolean } = {}) => {
    router.replace(href(patch), { scroll: opts.scroll ?? true });
  }, [router, href]);
  return { get: (k: string) => sp.get(k), href, replace };
}

/* ───────── Sorting ───────── */
export type SortDir = "asc" | "desc";
export interface Sort { key: string; dir: SortDir }
export const toggleSort = (sort: Sort, key: string): Sort => (sort.key === key ? { key, dir: sort.dir === "asc" ? "desc" : "asc" } : { key, dir: "asc" });
function cmpVal(a: unknown, b: unknown): number {
  if (typeof a === "number" && typeof b === "number") return a - b;
  if (typeof a === "boolean" && typeof b === "boolean") return Number(a) - Number(b);
  return String(a).localeCompare(String(b), undefined, { numeric: true, sensitivity: "base" });
}
/** Sort with empty values always last, whatever the direction. */
export function sortRows<T>(rows: T[], sort: Sort, pick: (row: T, key: string) => unknown): T[] {
  return rows.slice().sort((a, b) => {
    const va = pick(a, sort.key), vb = pick(b, sort.key);
    if ((va == null || va === "") && (vb == null || vb === "")) return 0;
    if (va == null || va === "") return 1;
    if (vb == null || vb === "") return -1;
    const r = cmpVal(va, vb);
    return sort.dir === "asc" ? r : -r;
  });
}

export function SortTh({ label, k, sort, onSort, num: isNum, style }: { label: string; k: string; sort: Sort; onSort: (k: string) => void; num?: boolean; style?: React.CSSProperties }) {
  const active = sort.key === k;
  return (
    <th className={cx(isNum && "is-num")} aria-sort={active ? (sort.dir === "asc" ? "ascending" : "descending") : undefined} style={style}>
      <button type="button" className={s.sortBtn} onClick={() => onSort(k)}>
        {label}
        {active ? (sort.dir === "asc" ? <CaretUp size={12} weight="bold" /> : <CaretDown size={12} weight="bold" />) : <CaretUpDown size={12} />}
      </button>
    </th>
  );
}

/* ───────── Pager ───────── */
export const PAGE_SIZES = [20, 40, 60, 100];
export function Pager({ page, size, total, onPage, onSize }: { page: number; size: number; total: number; onPage: (p: number) => void; onSize: (n: number) => void }) {
  const pages = Math.max(1, Math.ceil(total / size));
  const cur = Math.min(page, pages);
  const start = total ? (cur - 1) * size + 1 : 0, end = Math.min(total, cur * size);
  const first = Math.max(1, Math.min(cur - 2, pages - 4));
  const nums: number[] = [];
  for (let i = first; i <= Math.min(pages, first + 4); i++) nums.push(i);
  return (
    <div className="nf-pager">
      <span>{num(start)}–{num(end)} of {num(total)}</span>
      <div className="nf-pager-nav" aria-label="Pagination">
        <button type="button" aria-label="First page" disabled={cur === 1} onClick={() => onPage(1)}><CaretDoubleLeft size={12} /></button>
        <button type="button" aria-label="Previous page" disabled={cur === 1} onClick={() => onPage(cur - 1)}><CaretLeft size={12} /></button>
        {nums.map((n) => <button type="button" key={n} className={cx(n === cur && "is-active")} aria-current={n === cur ? "page" : undefined} onClick={() => onPage(n)}>{n}</button>)}
        <button type="button" aria-label="Next page" disabled={cur === pages} onClick={() => onPage(cur + 1)}><CaretRight size={12} /></button>
        <button type="button" aria-label="Last page" disabled={cur === pages} onClick={() => onPage(pages)}><CaretDoubleRight size={12} /></button>
      </div>
      <label className="nf-row" style={{ gap: 8 }}>
        <select className="nf-input is-sm" style={{ width: "auto" }} value={size} onChange={(e) => onSize(Number(e.target.value))} aria-label="Rows per page">
          {PAGE_SIZES.map((n) => <option key={n} value={n}>{n}</option>)}
        </select>
        <span>per page</span>
      </label>
    </div>
  );
}

/* ───────── Checkbox ───────── */
export function Check({ on, mixed, onChange, label }: { on: boolean; mixed?: boolean; onChange: (next: boolean) => void; label: string }) {
  return (
    <button type="button" role="checkbox" aria-checked={mixed ? "mixed" : on} aria-label={label} className={cx("nf-checkbox", (on || mixed) && "is-on")} onClick={(e) => { e.stopPropagation(); onChange(!on); }}>
      {mixed ? <Minus size={10} weight="bold" /> : on ? <CheckIcon size={10} weight="bold" /> : null}
    </button>
  );
}

/* ───────── Inline notice (replaces the mockups' toasts) ───────── */
export interface Notice { title: string; body?: string }
export function useNotice(ms = 6000): [Notice | null, (n: Notice | null) => void] {
  const [n, setN] = useState<Notice | null>(null);
  useEffect(() => { if (!n) return; const t = setTimeout(() => setN(null), ms); return () => clearTimeout(t); }, [n, ms]);
  return [n, setN];
}
export function NoticeBar({ notice, onClose }: { notice: Notice; onClose: () => void }) {
  return (
    <div className="nf-alert is-success" role="status">
      <CheckCircle size={20} weight="fill" style={{ color: "var(--nf-green-700)", flexShrink: 0 }} />
      <div style={{ flex: 1 }}><div className="nf-alert-title">{notice.title}</div>{notice.body && <div className="nf-alert-body">{notice.body}</div>}</div>
      <button type="button" className="nf-btn is-text is-sm is-icon" aria-label="Dismiss" onClick={onClose}><X size={16} /></button>
    </div>
  );
}

/* ───────── Modal ───────── */
export function Modal({ title, sub, onClose, children, width }: { title: string; sub?: ReactNode; onClose: () => void; children: ReactNode; width?: number }) {
  useEffect(() => {
    const h = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, [onClose]);
  return (
    <div className="nf-scrim" onClick={onClose}>
      <div className="nf-modal" role="dialog" aria-modal="true" aria-label={title} onClick={(e) => e.stopPropagation()} style={width ? { width } : undefined}>
        <div className="nf-row is-between" style={{ alignItems: "flex-start" }}>
          <div><h2 className="nf-modal-title">{title}</h2>{sub && <p className="nf-page-sub">{sub}</p>}</div>
          <button type="button" className="nf-btn is-line is-icon is-sm" aria-label="Close" onClick={onClose}><X size={16} /></button>
        </div>
        {children}
      </div>
    </div>
  );
}

/* ───────── Compose drawer ───────── */
export type Channel = "Email" | "SMS" | "In-app";
export interface Recipient { key: string; label: string; meta?: string }
const CHANNELS: { id: Channel; icon: ReactNode }[] = [
  { id: "Email", icon: <Envelope size={14} /> },
  { id: "SMS", icon: <DeviceMobile size={14} /> },
  { id: "In-app", icon: <ChatCircleText size={14} /> },
];
export function ComposeDrawer({ title, recipients, onClose, onRemove }: { title: string; recipients: Recipient[]; onClose: () => void; onRemove?: (key: string) => void }) {
  const [channel, setChannel] = useState<Channel>("Email");
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("");
  const [sent, setSent] = useState(false);
  useEffect(() => {
    const h = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, [onClose]);
  const canSend = recipients.length > 0 && body.trim().length > 0 && (channel !== "Email" || subject.trim().length > 0);
  const shown = recipients.slice(0, 8), more = recipients.length - shown.length;
  return (
    <>
      <div className={cx("nf-scrim", s.scrimBehind)} onClick={onClose} />
      <aside className="nf-drawer" role="dialog" aria-modal="true" aria-label={title}>
        <div className="nf-drawer-head">
          <div>
            <h2 className="nf-card-title">{title}</h2>
            <div className="nf-row-meta">{num(recipients.length)} recipient{recipients.length === 1 ? "" : "s"} · {channel}</div>
          </div>
          <button type="button" className="nf-btn is-line is-icon is-sm" aria-label="Close" onClick={onClose}><X size={16} /></button>
        </div>
        <div className="nf-drawer-body">
          {sent ? (
            <>
              <div className="nf-alert is-success" role="status">
                <CheckCircle size={20} weight="fill" style={{ color: "var(--nf-green-700)", flexShrink: 0 }} />
                <div>
                  <div className="nf-alert-title">Message queued (prototype)</div>
                  <div className="nf-alert-body">Your {channel === "Email" ? "email" : channel === "SMS" ? "text message" : "in-app message"} to {num(recipients.length)} recipient{recipients.length === 1 ? "" : "s"} would go out from here. Nothing is sent in this prototype.</div>
                </div>
              </div>
              <dl className="nf-kv">
                <dt>Channel</dt><dd>{channel}</dd>
                {channel === "Email" && <><dt>Subject</dt><dd>{subject}</dd></>}
                <dt>To</dt><dd style={{ textAlign: "right", fontWeight: 400 }}>{recipients.slice(0, 3).map((r) => r.label).join(", ")}{recipients.length > 3 ? ` and ${num(recipients.length - 3)} more` : ""}</dd>
              </dl>
              <div className="nf-row" style={{ justifyContent: "flex-end" }}><button type="button" className="nf-btn is-primary" onClick={onClose}>Done</button></div>
            </>
          ) : (
            <>
              <div className="nf-field">
                <span className="nf-label">To</span>
                <div className="nf-row is-wrap" style={{ gap: 8 }}>
                  {shown.map((r) => (
                    <span className={s.chip} key={r.key}>
                      <span>{r.label}{r.meta ? ` · ${r.meta}` : ""}</span>
                      {onRemove && <button type="button" aria-label={`Remove ${r.label}`} onClick={() => onRemove(r.key)}><X size={12} /></button>}
                    </span>
                  ))}
                  {more > 0 && <span className={s.chip}><span>+{num(more)} more</span></span>}
                  {recipients.length === 0 && <span className="nf-helper">No recipients. Close this panel and select who to message.</span>}
                </div>
              </div>
              <div className="nf-field">
                <span className="nf-label">Channel</span>
                <div className="nf-seg" role="tablist" aria-label="Channel">
                  {CHANNELS.map((c) => <button type="button" key={c.id} role="tab" aria-selected={channel === c.id} className={cx(channel === c.id && "is-active")} onClick={() => setChannel(c.id)}>{c.icon}{c.id}</button>)}
                </div>
              </div>
              {channel === "Email" && (
                <label className="nf-field">
                  <span className="nf-label">Subject</span>
                  <input className="nf-input" value={subject} onChange={(e) => setSubject(e.target.value)} placeholder="What is this about?" />
                </label>
              )}
              <label className="nf-field">
                <span className="nf-label">Message</span>
                <textarea className={cx("nf-input", s.textarea)} rows={7} value={body} onChange={(e) => setBody(e.target.value)} placeholder={channel === "SMS" ? "Keep it short. Replies come to your phone." : "Write your message"} />
                <span className="nf-helper">{channel === "SMS" ? `${body.length} characters · ${Math.max(1, Math.ceil(body.length / 160))} segment${body.length > 160 ? "s" : ""}` : channel === "In-app" ? "Shows in their back office alerts the next time they sign in." : "Plain text in this prototype. Your signature is added when it goes out."}</span>
              </label>
              <div className="nf-row" style={{ justifyContent: "flex-end" }}>
                <button type="button" className="nf-btn is-line" onClick={onClose}>Cancel</button>
                <button type="button" className="nf-btn is-primary" disabled={!canSend} onClick={() => setSent(true)}><PaperPlaneTilt size={20} />Send {channel === "Email" ? "email" : channel === "SMS" ? "text" : "message"}</button>
              </div>
            </>
          )}
        </div>
      </aside>
    </>
  );
}

/* ───────── Mobile cards ───────── */
export function Cards({ children }: { children: ReactNode }) { return <ul className={s.cards}>{children}</ul>; }
export function MCard({ selected, head, children, foot }: { selected?: boolean; head: ReactNode; children: ReactNode; foot?: ReactNode }) {
  return (
    <li className={cx(s.card, selected && s.isSelected)}>
      <div className={s.cardHead}>{head}</div>
      {children}
      {foot && <div className={s.cardAct}>{foot}</div>}
    </li>
  );
}
export function KV({ k, v }: { k: string; v: ReactNode }) { return <div className={s.kv}><span className={s.k}>{k}</span><span className={s.v}>{v}</span></div>; }
export const tableOnly = s.tableOnly;

/* ───────── Communication log ───────── */
export type LogKind = "note" | "email" | "sms" | "call" | "order" | "rank" | "system";
export interface LogEntry { id: string; date: string; kind: LogKind; title: string; body?: string }
const LOG_ICON: Record<LogKind, ReactNode> = {
  note: <NotePencil size={16} />, email: <Envelope size={16} />, sms: <DeviceMobile size={16} />, call: <Phone size={16} />, order: <Package size={16} />, rank: <Trophy size={16} />, system: <Sparkle size={16} />,
};
export function LogList({ entries, empty = "Nothing logged yet." }: { entries: LogEntry[]; empty?: string }) {
  if (!entries.length) return <p className="nf-helper">{empty}</p>;
  return (
    <ol className={s.log}>
      {entries.map((e) => (
        <li key={e.id} className={s.logItem}>
          <span className={cx(s.logIcon, e.kind === "note" && s.isNote)} aria-hidden="true">{LOG_ICON[e.kind]}</span>
          <div style={{ minWidth: 0, flex: 1 }}>
            <div className={s.logTitle}>{e.title}</div>
            {e.body && <div className={s.logBody}>{e.body}</div>}
          </div>
          <span className="nf-row-meta" style={{ whiteSpace: "nowrap" }}>{fmtDate(e.date)}</span>
        </li>
      ))}
    </ol>
  );
}
export function AddNote({ onAdd, placeholder }: { onAdd: (text: string) => void; placeholder: string }) {
  const [text, setText] = useState("");
  const [err, setErr] = useState(false);
  return (
    <form className="nf-field" onSubmit={(e) => { e.preventDefault(); const t = text.trim(); if (!t) { setErr(true); return; } onAdd(t); setText(""); setErr(false); }}>
      <label className="nf-label" htmlFor="new-note">Add a note</label>
      <textarea id="new-note" className={cx("nf-input", s.textarea, err && "is-error")} rows={3} value={text} onChange={(e) => { setText(e.target.value); if (err && e.target.value.trim()) setErr(false); }} placeholder={placeholder} />
      <div className="nf-row is-between">
        <span className={cx("nf-helper", err && "is-error")}>{err ? "Write something before saving." : "Notes stay private to you."}</span>
        <button type="submit" className="nf-btn is-primary is-sm">Save note</button>
      </div>
    </form>
  );
}

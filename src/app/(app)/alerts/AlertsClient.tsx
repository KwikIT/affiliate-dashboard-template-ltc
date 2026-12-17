"use client";
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  Bell, BellSlash, Check, Checks, Copy, CurrencyDollar, ShoppingCartSimple, UserPlus, Package, UsersThree,
  ArrowsClockwise, Trophy, Info, Phone, EnvelopeSimple, ArrowSquareOut, Archive, MagnifyingGlass, Tray,
} from "@phosphor-icons/react";
import { PageHead, Card, Empty } from "@/components/ui";
import { fmtDate, fmtDateTime, relTime, cx } from "@/lib/format";
import type { AlertCategory } from "@/lib/data/types";
import s from "./alerts.module.css";

export interface AlertRow {
  id: string;
  category: AlertCategory;
  date: string;
  title: string;
  body: string;
  read: boolean;
  orderNumber: string | null;
  personId: string | null;
  personName: string | null;
  amount: number | null;
  contact: { name: string; phone: string; email: string } | null;
}

type Tone = "" | "is-success" | "is-warning" | "is-danger" | "is-neutral";
const CATS: { key: AlertCategory; label: string; tone: Tone; Icon: typeof Bell }[] = [
  { key: "commission", label: "Commissions", tone: "", Icon: CurrencyDollar },
  { key: "customer-order", label: "Customer orders", tone: "is-success", Icon: ShoppingCartSimple },
  { key: "rep-order", label: "Distributor orders", tone: "is-success", Icon: Package },
  { key: "customer-signup", label: "Customer signups", tone: "", Icon: UserPlus },
  { key: "rep-signup", label: "Distributor signups", tone: "", Icon: UsersThree },
  { key: "autoship", label: "Autoship", tone: "is-warning", Icon: ArrowsClockwise },
  { key: "rank", label: "Rank changes", tone: "", Icon: Trophy },
  { key: "system", label: "System", tone: "is-neutral", Icon: Info },
];
const CAT_BY_KEY = Object.fromEntries(CATS.map((c) => [c.key, c])) as Record<AlertCategory, (typeof CATS)[number]>;

type Filter = "all" | "unread" | AlertCategory;
const PAGE = 12;

/** Voice rules: second person, no hype, no exclamation marks. */
function cleanCopy(text: string) {
  return text
    .replace(/YOU'VE GOT/gi, "You have")
    .replace(/Congratulations!?\s*/gi, "")
    .replace(/!+/g, ".")
    .replace(/\.\./g, ".")
    .trim();
}

function orderHref(a: AlertRow) {
  if (!a.orderNumber) return null;
  return a.category === "customer-order" ? `/orders/customers?order=${a.orderNumber}` : `/orders/personal?order=${a.orderNumber}`;
}
function personHref(a: AlertRow) {
  if (!a.personId) return null;
  return a.personId.startsWith("C") ? `/organization/customers?customer=${a.personId}` : `/organization/distributors?member=${a.personId}`;
}

export function AlertsClient({ rows, today, meId }: { rows: AlertRow[]; today: string; meId: string }) {
  const [items, setItems] = useState(rows);
  const [archived, setArchived] = useState<Set<string>>(() => new Set());
  const [filter, setFilter] = useState<Filter>("all");
  const [q, setQ] = useState("");
  const [shown, setShown] = useState(PAGE);
  const [copied, setCopied] = useState<string | null>(null);
  const [toast, setToast] = useState<{ msg: string; undo?: () => void } | null>(null);

  const now = useMemo(() => new Date(today + "T23:59:00Z"), [today]);
  const yesterday = useMemo(() => new Date(new Date(today + "T12:00:00Z").getTime() - 86400000).toISOString().slice(0, 10), [today]);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 5000);
    return () => clearTimeout(t);
  }, [toast]);
  useEffect(() => {
    if (!copied) return;
    const t = setTimeout(() => setCopied(null), 1600);
    return () => clearTimeout(t);
  }, [copied]);

  const live = useMemo(() => items.filter((a) => !archived.has(a.id)), [items, archived]);
  const counts = useMemo(() => {
    const c: Record<string, number> = { all: live.length, unread: live.filter((a) => !a.read).length };
    for (const cat of CATS) c[cat.key] = live.filter((a) => a.category === cat.key).length;
    return c;
  }, [live]);

  const filtered = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return live.filter((a) => {
      if (filter === "unread" && a.read) return false;
      if (filter !== "all" && filter !== "unread" && a.category !== filter) return false;
      if (!needle) return true;
      return [a.title, a.body, a.personName ?? "", a.orderNumber ?? "", a.contact?.email ?? "", a.contact?.phone ?? ""].join(" ").toLowerCase().includes(needle);
    });
  }, [live, filter, q]);

  const visible = filtered.slice(0, shown);
  const groups = useMemo(() => {
    const out: { key: string; label: string; items: AlertRow[] }[] = [];
    for (const a of visible) {
      const day = a.date.slice(0, 10);
      const label = day === today ? "Today" : day === yesterday ? "Yesterday" : fmtDate(day);
      const g = out[out.length - 1];
      if (g && g.key === day) g.items.push(a); else out.push({ key: day, label, items: [a] });
    }
    return out;
  }, [visible, today, yesterday]);

  const setRead = (id: string, read: boolean) => setItems((xs) => xs.map((a) => (a.id === id ? { ...a, read } : a)));
  const markAllRead = () => {
    const ids = new Set(filtered.map((a) => a.id));
    setItems((xs) => xs.map((a) => (ids.has(a.id) ? { ...a, read: true } : a)));
    setToast({ msg: ids.size === 1 ? "1 alert marked as read." : `${ids.size} alerts marked as read.` });
  };
  const archive = (id: string) => {
    setArchived((prev) => new Set(prev).add(id));
    setToast({ msg: "Alert archived.", undo: () => setArchived((prev) => { const n = new Set(prev); n.delete(id); return n; }) });
  };
  const copy = async (key: string, text: string) => {
    try { await navigator.clipboard?.writeText(text); } catch { /* clipboard unavailable — the chip still shows the value */ }
    setCopied(key);
  };
  const pick = (f: Filter) => { setFilter(f); setShown(PAGE); };

  const unread = counts.unread;
  const railItems: { key: Filter; label: string; Icon: typeof Bell }[] = [
    { key: "all", label: "All alerts", Icon: Tray },
    { key: "unread", label: "Unread", Icon: Bell },
  ];

  const renderRail = (mobile?: boolean) =>
    mobile ? (
      <div className={s.mobileRail} role="tablist" aria-label="Alert categories">
        {[...railItems, ...CATS.map((c) => ({ key: c.key as Filter, label: c.label, Icon: c.Icon }))].map((r) => (
          <button key={r.key} type="button" role="tab" aria-selected={filter === r.key} className={cx("nf-pill", s.nfPill, filter === r.key && "is-active")} onClick={() => pick(r.key)}>
            <r.Icon size={14} /> {r.label} <span style={{ opacity: 0.7 }}>{counts[r.key] ?? 0}</span>
          </button>
        ))}
      </div>
    ) : (
      <nav className={s.rail} aria-label="Alert categories">
        {railItems.map((r) => (
          <button key={r.key} type="button" className={cx(s.railBtn, filter === r.key && s.isActive)} onClick={() => pick(r.key)}>
            <r.Icon size={18} /> {r.label} <span className={s.railCount}>{counts[r.key]}</span>
          </button>
        ))}
        <div className={s.railDivider} />
        {CATS.map((c) => (
          <button key={c.key} type="button" className={cx(s.railBtn, filter === c.key && s.isActive)} onClick={() => pick(c.key)}>
            <c.Icon size={18} /> {c.label} <span className={s.railCount}>{counts[c.key]}</span>
          </button>
        ))}
      </nav>
    );

  return (
    <main className="nf-main">
      <PageHead
        title="Alerts"
        sub={unread === 0 ? "You are caught up. New activity from your team and customers lands here." : `${unread} unread ${unread === 1 ? "alert" : "alerts"} across commissions, orders, signups and your team.`}
        actions={
          <button type="button" className="nf-btn is-line" onClick={markAllRead} disabled={filtered.every((a) => a.read)}>
            <Checks size={20} /> Mark all read
          </button>
        }
      />

      <div className={s.layout}>
        {renderRail()}
        <div className={s.feed}>
          <div className={s.toolbar}>
            {renderRail(true)}
            <div className={cx(s.search, s.searchWrap)}>
              <MagnifyingGlass size={18} />
              <input className="nf-input" value={q} onChange={(e) => { setQ(e.target.value); setShown(PAGE); }} placeholder="Search alerts, names, order numbers" aria-label="Search alerts" />
            </div>
            <span className="nf-row-meta">{filtered.length === live.length ? `${live.length} alerts` : `${filtered.length} of ${live.length} alerts`}</span>
          </div>

          {groups.length === 0 ? (
            <Card>
              <Empty
                icon={<BellSlash size={24} />}
                title={q.trim() ? "No alerts match your search" : filter === "unread" ? "No unread alerts" : "No alerts in this category"}
                body={q.trim() ? "Try a name, an order number or a word from the alert." : "New activity from your team and customers will show up here."}
                action={(q.trim() || filter !== "all") ? <button type="button" className="nf-btn is-line" onClick={() => { setQ(""); pick("all"); }}>Show all alerts</button> : undefined}
              />
            </Card>
          ) : (
            groups.map((g) => (
              <section key={g.key} className={s.group} aria-label={g.label}>
                <h2 className={s.dayHead}>{g.label}</h2>
                <Card flush>
                  {g.items.map((a) => {
                    const meta = CAT_BY_KEY[a.category];
                    const oHref = orderHref(a);
                    const pHref = personHref(a);
                    const isMe = a.personId === meId;
                    return (
                      <article key={a.id} className={cx(s.item, !a.read && s.isUnread)} aria-label={cleanCopy(a.title)}>
                        <div className={s.row1}>
                          <span className={cx("nf-icon-tile", meta.tone)} aria-hidden="true"><meta.Icon size={20} /></span>
                          <div className={s.meta}>
                            <div className={s.title}>{!a.read && <span className={s.dot} aria-label="Unread" />}<span>{cleanCopy(a.title)}</span></div>
                            <div className={s.time} title={fmtDateTime(a.date)}>{relTime(a.date, now)} · {meta.label}</div>
                          </div>
                          <button type="button" className={s.menuBtn} onClick={() => setRead(a.id, !a.read)} title={a.read ? "Mark as unread" : "Mark as read"} aria-label={a.read ? "Mark as unread" : "Mark as read"}>
                            {a.read ? <Bell size={18} /> : <Check size={18} />}
                          </button>
                        </div>
                        <p className={s.body}>{cleanCopy(a.body)}</p>

                        {a.contact && (
                          <div className={s.contact}>
                            <span className={s.contactLabel}>Contact</span>
                            <div className={s.chips}>
                              <span className={s.chip}>
                                {pHref ? <Link href={pHref} onClick={() => setRead(a.id, true)}><UserPlus size={14} /><span>{a.contact.name}</span></Link> : <span className="static"><span>{a.contact.name}</span></span>}
                              </span>
                              <span className={s.chip}>
                                <a href={`tel:${a.contact.phone.replace(/[^+\d]/g, "")}`}><Phone size={14} /><span>{a.contact.phone}</span></a>
                                <button type="button" className={cx(copied === a.id + "p" && s.copied)} onClick={() => copy(a.id + "p", a.contact!.phone)} aria-label="Copy phone number" title={copied === a.id + "p" ? "Copied" : "Copy"}>
                                  {copied === a.id + "p" ? <Check size={14} /> : <Copy size={14} />}
                                </button>
                              </span>
                              <span className={s.chip}>
                                <a href={`mailto:${a.contact.email}`}><EnvelopeSimple size={14} /><span>{a.contact.email}</span></a>
                                <button type="button" className={cx(copied === a.id + "e" && s.copied)} onClick={() => copy(a.id + "e", a.contact!.email)} aria-label="Copy email address" title={copied === a.id + "e" ? "Copied" : "Copy"}>
                                  {copied === a.id + "e" ? <Check size={14} /> : <Copy size={14} />}
                                </button>
                              </span>
                            </div>
                          </div>
                        )}

                        <div className={s.footer}>
                          {oHref && <Link href={oHref} className={s.footerLink} onClick={() => setRead(a.id, true)}><ArrowSquareOut size={14} /> View order {a.orderNumber}</Link>}
                          {pHref && !a.contact && !isMe && <Link href={pHref} className={s.footerLink} onClick={() => setRead(a.id, true)}>{a.personName}</Link>}
                          {!oHref && !pHref && <span className="nf-row-meta">{fmtDateTime(a.date)}</span>}
                          <div className={s.footerActions}>
                            <button type="button" className={s.footerBtn} onClick={() => setRead(a.id, !a.read)}>{a.read ? <><Bell size={14} /> Mark unread</> : <><Check size={14} /> Mark read</>}</button>
                            <button type="button" className={s.footerBtn} onClick={() => archive(a.id)}><Archive size={14} /> Archive</button>
                          </div>
                        </div>
                      </article>
                    );
                  })}
                </Card>
              </section>
            ))
          )}

          {filtered.length > shown && (
            <div className="nf-row" style={{ justifyContent: "center", flexDirection: "column", gap: 8 }}>
              <button type="button" className="nf-btn is-line" onClick={() => setShown((n) => n + PAGE)}>Load {Math.min(PAGE, filtered.length - shown)} more</button>
              <span className="nf-row-meta">Showing {visible.length} of {filtered.length}</span>
            </div>
          )}
        </div>
      </div>

      {toast && (
        <div className={s.toast} role="status">
          <span className="nf-icon-tile is-success" style={{ width: 32, height: 32 }}><Check size={16} /></span>
          <span style={{ flex: 1 }}>{toast.msg}</span>
          {toast.undo && <button type="button" className="nf-btn is-text is-sm" onClick={() => { toast.undo?.(); setToast(null); }}>Undo</button>}
        </div>
      )}
    </main>
  );
}

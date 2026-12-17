"use client";
import { useMemo, useState } from "react";
import Link from "next/link";
import { CaretDown, CaretUp, Envelope, EnvelopeSimple, MagnifyingGlass, Phone, Star, UsersThree, X } from "@phosphor-icons/react";
import { Avatar, Badge, Card, Empty, Money, PageHead, StatusBadge } from "@/components/ui";
import type { Autoship, Customer, Order } from "@/lib/data/types";
import { cx, fmtDate, num } from "@/lib/format";
import { AddNote, Cards, Check, ComposeDrawer, KV, LogList, MCard, NoticeBar, Pager, SortTh, sortRows, tableOnly, toggleSort, useNotice, useUrlState, type LogEntry, type Recipient, type Sort } from "../distributors/shared";
import s from "../distributors/groups.module.css";

/* ───────── Props (compact records from the server) ───────── */
export interface CGroupRow { id: string; key: string; name: string; description: string; memberIds: string[]; favorite: boolean; createdDate: string }
export interface CustomerRow { id: string; name: string; type: "Retail" | "Preferred"; joinDate: string; lastOrderDate: string | null; orderCount: number; lifetimeSpend: number; autoshipStatus: string | null; referredBy: string; referredById: string | null; favorite: string; tone: number }
export interface CustomerProfile { customer: Customer; sponsorName: string | null; sponsorId: string; referredByName: string | null; autoship: Autoship | null; orders: Order[]; referred: CustomerRow[]; favoriteProduct: string; log: LogEntry[] }
interface Props { groups: CGroupRow[]; customers: CustomerRow[]; meId: string; today: string; profile: CustomerProfile | null; requestedCustomer: string | null }

const BASE = "/organization/customers";
const TypeBadge = ({ type }: { type: CustomerRow["type"] }) => <Badge tone={type === "Preferred" ? "brand" : "neutral"}>{type}</Badge>;

export function CustomerGroupsClient({ groups: initial, customers, meId, today, profile, requestedCustomer }: Props) {
  const { get, href } = useUrlState();
  const groupKey = get("group");
  const customerId = get("customer") ?? requestedCustomer;

  const [groups, setGroups] = useState<CGroupRow[]>(initial);
  const [notice, setNotice] = useNotice();
  const [compose, setCompose] = useState<{ title: string; recipients: Recipient[] } | null>(null);
  const byId = useMemo(() => new Map(customers.map((c) => [c.id, c])), [customers]);
  const group = groupKey ? groups.find((g) => g.key === groupKey) ?? null : null;

  const toggleFavorite = (key: string) => setGroups((gs) => gs.map((g) => (g.key === key ? { ...g, favorite: !g.favorite } : g)));
  const messageCustomers = (ids: string[], title: string) => setCompose({ title, recipients: ids.map((id) => { const c = byId.get(id); return { key: id, label: c?.name ?? id, meta: c?.type }; }) });

  let body: React.ReactNode;
  let wide = false;
  if (customerId) {
    body = profile && profile.customer.id === customerId
      ? <CustomerView key={customerId} p={profile} group={group} href={href} meId={meId} today={today} onMessage={() => setCompose({ title: `Message ${profile.customer.first}`, recipients: [{ key: profile.customer.id, label: profile.customer.name, meta: profile.customer.type }] })} />
      : <NotFound what="customer" id={customerId} />;
  } else if (groupKey) {
    wide = true;
    const rows = group ? group.memberIds.map((id) => byId.get(id)).filter((c): c is CustomerRow => !!c) : [];
    body = group
      ? <GroupView key={group.key} group={group} rows={rows} href={href} onFavorite={() => toggleFavorite(group.key)} onMessageGroup={() => setCompose({ title: `Message ${group.name}`, recipients: [{ key: group.key, label: group.name, meta: `${num(rows.length)} customers` }] })} onMessageSelected={(ids) => messageCustomers(ids, `Message ${num(ids.length)} selected`)} />
      : <NotFound what="group" id={groupKey} />;
  } else {
    body = <ListView groups={groups} href={href} onFavorite={toggleFavorite} onMessageAll={(keys) => { const chosen = keys.length ? groups.filter((g) => keys.includes(g.key)) : groups.filter((g) => g.key === "customers"); setCompose({ title: "Message all", recipients: chosen.map((g) => ({ key: g.key, label: g.name, meta: `${num(g.memberIds.length)} customers` })) }); }} />;
  }

  return (
    <main className={cx("nf-main", wide && "is-wide")}>
      {notice && <NoticeBar notice={notice} onClose={() => setNotice(null)} />}
      {body}
      {compose && <ComposeDrawer title={compose.title} recipients={compose.recipients} onClose={() => setCompose(null)} onRemove={(key) => setCompose((c) => (c ? { ...c, recipients: c.recipients.filter((r) => r.key !== key) } : c))} />}
    </main>
  );
}

function NotFound({ what, id }: { what: "customer" | "group"; id: string }) {
  return (
    <>
      <PageHead crumbs={[{ label: "Organization", href: "/organization" }, { label: "Customer Groups", href: BASE }]} title="Customer Groups" />
      <Card>
        <Empty icon={<UsersThree size={24} />} title={what === "customer" ? "Customer not found" : "Group not found"} body={what === "customer" ? `No customer with ID ${id} is in your organization.` : `There is no group called “${id}”.`} action={<Link className="nf-btn is-primary" href={BASE}>Back to Customer Groups</Link>} />
      </Card>
    </>
  );
}

/* ───────── View A — groups list ───────── */
function ListView({ groups, href, onFavorite, onMessageAll }: { groups: CGroupRow[]; href: (p: Record<string, string | null>) => string; onFavorite: (key: string) => void; onMessageAll: (keys: string[]) => void }) {
  const [q, setQ] = useState("");
  const [onlyFav, setOnlyFav] = useState(false);
  const [sort, setSort] = useState<Sort>({ key: "", dir: "asc" });
  const [selected, setSelected] = useState<string[]>([]);
  const rows = groups.filter((g) => (!q || g.name.toLowerCase().includes(q.trim().toLowerCase())) && (!onlyFav || g.favorite));
  const sorted = sort.key ? sortRows(rows, sort, (g, k) => (k === "members" ? g.memberIds.length : g.name)) : rows;
  const toggle = (key: string, on: boolean) => setSelected((sel) => (on ? [...sel, key] : sel.filter((k) => k !== key)));

  return (
    <>
      <PageHead crumbs={[{ label: "Organization", href: "/organization" }, { label: "Customer Groups" }]} title="Customer Groups" sub="Your personally sponsored customers, grouped by how recently they bought, their customer type and what they buy."
        actions={<label className="nf-search" style={{ width: 280 }}><MagnifyingGlass size={20} /><input type="search" placeholder="Search groups" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search groups" /></label>} />
      <div className="nf-row is-between is-wrap">
        <button type="button" className="nf-btn is-primary" onClick={() => onMessageAll(selected)}><Envelope size={20} />{selected.length ? `Message ${num(selected.length)} selected` : "Message All"}</button>
        <div className="nf-pills">
          <button type="button" className={cx("nf-pill", !onlyFav && "is-active")} onClick={() => setOnlyFav(false)}>All groups</button>
          <button type="button" className={cx("nf-pill", onlyFav && "is-active")} onClick={() => setOnlyFav(true)}><Star size={12} weight="fill" />Favorites</button>
        </div>
      </div>
      <Card flush title="Customer Groups" sub={`${num(sorted.length)} of ${num(groups.length)} groups${selected.length ? ` · ${num(selected.length)} selected` : ""}`}>
        {sorted.length === 0 ? (
          q ? <Empty icon={<MagnifyingGlass size={24} />} title="No groups match your search" body="Try a different name, or clear the search to see every customer group." action={<button type="button" className="nf-btn is-primary" onClick={() => setQ("")}>Clear search</button>} />
            : <Empty icon={<Star size={24} />} title="No favorites yet" body="Tap the star next to a group to keep it at hand." action={<button type="button" className="nf-btn is-primary" onClick={() => setOnlyFav(false)}>Show all groups</button>} />
        ) : (
          <>
            <div className={cx("nf-table-wrap", tableOnly)} style={{ boxShadow: "none", borderRadius: 0 }}>
              <table className="nf-table">
                <thead><tr>
                  <th style={{ width: 48 }}><Check on={selected.length > 0 && selected.length === sorted.length} mixed={selected.length > 0 && selected.length < sorted.length} onChange={(on) => setSelected(on ? sorted.map((g) => g.key) : [])} label="Select all groups" /></th>
                  <th style={{ width: 48 }}><span className="nf-sm">Fav</span></th>
                  <SortTh label="Group" k="name" sort={sort} onSort={(k) => setSort(toggleSort(sort, k))} />
                  <SortTh label="Members" k="members" sort={sort} onSort={(k) => setSort(toggleSort(sort, k))} num />
                  <th style={{ width: 120 }}>Actions</th>
                </tr></thead>
                <tbody>
                  {sorted.map((g) => (
                    <tr key={g.key} className={cx(selected.includes(g.key) && "is-selected")}>
                      <td>{g.memberIds.length > 0 && <Check on={selected.includes(g.key)} onChange={(on) => toggle(g.key, on)} label={`Select ${g.name}`} />}</td>
                      <td><button type="button" className={cx(s.star, g.favorite && s.isOn)} aria-pressed={g.favorite} aria-label={g.favorite ? `Remove ${g.name} from favorites` : `Add ${g.name} to favorites`} onClick={() => onFavorite(g.key)}><Star size={18} weight={g.favorite ? "fill" : "regular"} /></button></td>
                      <td><Link href={href({ group: g.key })} className="nf-lead">{g.name}</Link><span className="nf-support">{g.description}</span></td>
                      <td className="is-num">{num(g.memberIds.length)}</td>
                      <td><button type="button" className="nf-btn is-text is-sm" disabled={!g.memberIds.length} onClick={() => onMessageAll([g.key])}><Envelope size={16} />Message</button></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Cards>
              {sorted.map((g) => (
                <MCard key={g.key} selected={selected.includes(g.key)}
                  head={<><div style={{ minWidth: 0 }}><Link href={href({ group: g.key })} className="nf-row-title" style={{ color: "var(--nf-text-brand)" }}>{g.name}</Link><div className="nf-row-meta">{g.description}</div></div><button type="button" className={cx(s.star, g.favorite && s.isOn)} aria-pressed={g.favorite} aria-label="Favorite" onClick={() => onFavorite(g.key)}><Star size={18} weight={g.favorite ? "fill" : "regular"} /></button></>}
                  foot={g.memberIds.length ? <><span>Select</span><Check on={selected.includes(g.key)} onChange={(on) => toggle(g.key, on)} label={`Select ${g.name}`} /></> : undefined}>
                  <KV k="Members" v={num(g.memberIds.length)} />
                </MCard>
              ))}
            </Cards>
          </>
        )}
      </Card>
    </>
  );
}

/* ───────── View B — customers in a group ───────── */
type AsFilter = "" | "Active" | "Paused" | "Payment failed" | "Cancelled" | "none";
function GroupView({ group, rows, href, onFavorite, onMessageGroup, onMessageSelected }: { group: CGroupRow; rows: CustomerRow[]; href: (p: Record<string, string | null>) => string; onFavorite: () => void; onMessageGroup: () => void; onMessageSelected: (ids: string[]) => void }) {
  const [fName, setFName] = useState(""); const [fId, setFId] = useState(""); const [fType, setFType] = useState(""); const [fFrom, setFFrom] = useState(""); const [fAs, setFAs] = useState<AsFilter>("");
  const [adv, setAdv] = useState(false);
  const [sort, setSort] = useState<Sort>({ key: "name", dir: "asc" });
  const [page, setPage] = useState(1); const [size, setSize] = useState(20);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const upd = <T,>(set: (v: T) => void) => (v: T) => { set(v); setPage(1); };

  const filtered = useMemo(() => {
    const n = fName.trim().toLowerCase(), i = fId.trim().toLowerCase();
    return rows.filter((c) => (!n || c.name.toLowerCase().includes(n)) && (!i || c.id.toLowerCase().includes(i)) && (!fType || c.type === fType) && (!fFrom || c.joinDate >= fFrom) && (!fAs || (fAs === "none" ? !c.autoshipStatus : c.autoshipStatus === fAs)));
  }, [rows, fName, fId, fType, fFrom, fAs]);
  const sorted = useMemo(() => sortRows(filtered, sort, (c, k) => (k === "id" ? c.id : k === "type" ? c.type : k === "joinDate" ? c.joinDate : k === "lastOrderDate" ? c.lastOrderDate : k === "orderCount" ? c.orderCount : k === "lifetimeSpend" ? c.lifetimeSpend : k === "autoship" ? c.autoshipStatus : k === "referredBy" ? c.referredBy : c.name)), [filtered, sort]);
  const pages = Math.max(1, Math.ceil(sorted.length / size)); const cur = Math.min(page, pages);
  const pageRows = sorted.slice((cur - 1) * size, cur * size);
  const allOnPage = pageRows.length > 0 && pageRows.every((c) => selected.has(c.id));
  const someOnPage = pageRows.some((c) => selected.has(c.id));
  const filtersOn = !!(fName || fId || fType || fFrom || fAs);
  const clear = () => { setFName(""); setFId(""); setFType(""); setFFrom(""); setFAs(""); setPage(1); };
  const pick = (id: string, on: boolean) => setSelected((sel) => { const n = new Set(sel); if (on) n.add(id); else n.delete(id); return n; });
  const ids = [...selected];

  return (
    <>
      <PageHead crumbs={[{ label: "Organization", href: "/organization" }, { label: "Customer Groups", href: BASE }, { label: group.name }]} title={group.name} sub={group.description}
        actions={<>
          <button type="button" className="nf-btn is-line" aria-pressed={group.favorite} onClick={onFavorite}><Star size={20} weight={group.favorite ? "fill" : "regular"} style={group.favorite ? { color: "var(--nf-yellow-600)" } : undefined} />{group.favorite ? "Favorite" : "Add to favorites"}</button>
          <button type="button" className="nf-btn is-primary" onClick={onMessageGroup}><Envelope size={20} />Message group</button>
        </>} />

      <Card title="Search customers" sub="Membership updates as customers order.">
        <div className={s.filterGrid}>
          <label className="nf-field"><span className="nf-label">Full name</span><input className="nf-input" value={fName} onChange={(e) => upd(setFName)(e.target.value)} placeholder="Start typing a name" /></label>
          <label className="nf-field"><span className="nf-label">Customer ID</span><input className="nf-input" value={fId} onChange={(e) => upd(setFId)(e.target.value)} placeholder="C10001" /></label>
        </div>
        <div><button type="button" className="nf-btn is-text is-sm" aria-expanded={adv} onClick={() => setAdv((a) => !a)}>Advanced filter {adv ? <CaretUp size={16} /> : <CaretDown size={16} />}</button></div>
        {adv && (
          <div className={s.filterGrid3}>
            <label className="nf-field"><span className="nf-label">Customer type</span><select className="nf-input" value={fType} onChange={(e) => upd(setFType)(e.target.value)}><option value="">All</option><option value="Retail">Retail</option><option value="Preferred">Preferred</option></select></label>
            <label className="nf-field"><span className="nf-label">Joined on or after</span><input type="date" className="nf-input" value={fFrom} onChange={(e) => upd(setFFrom)(e.target.value)} /></label>
            <label className="nf-field"><span className="nf-label">Autoship</span><select className="nf-input" value={fAs} onChange={(e) => upd(setFAs)(e.target.value as AsFilter)}><option value="">Any</option><option value="Active">Active</option><option value="Paused">Paused</option><option value="Payment failed">Payment failed</option><option value="Cancelled">Cancelled</option><option value="none">No autoship</option></select></label>
          </div>
        )}
        <div className="nf-row is-between is-wrap">
          <span className="nf-helper">{num(filtered.length)} of {num(rows.length)} customers match{filtersOn ? "" : " · no filters applied"}</span>
          {filtersOn && <button type="button" className="nf-btn is-line is-sm" onClick={clear}><X size={16} />Clear filters</button>}
        </div>
      </Card>

      <Card flush title={`${num(sorted.length)} customer${sorted.length === 1 ? "" : "s"}`} sub={selected.size ? `${num(selected.size)} selected` : "Select rows to message several people at once"}
        actions={<button type="button" className="nf-btn is-primary" disabled={!selected.size} onClick={() => onMessageSelected(ids)}><Envelope size={20} />Message selected{selected.size ? ` (${num(selected.size)})` : ""}</button>}>
        {selected.size > 0 && (
          <div className={s.bulkBar}>
            <span><b>{num(selected.size)}</b> selected</span>
            <div className="nf-row" style={{ gap: 8 }}>
              {sorted.length > selected.size && <button type="button" className="nf-btn is-text is-sm" onClick={() => setSelected(new Set(sorted.map((c) => c.id)))}>Select all {num(sorted.length)}</button>}
              <button type="button" className="nf-btn is-text is-sm" onClick={() => setSelected(new Set())}>Clear</button>
            </div>
          </div>
        )}
        {sorted.length === 0 ? (
          filtersOn
            ? <Empty icon={<MagnifyingGlass size={24} />} title="No customers match your search" body="Try a different name or ID, or clear the filters to see everyone in this group." action={<button type="button" className="nf-btn is-primary" onClick={clear}>Clear filters</button>} />
            : <Empty icon={<UsersThree size={24} />} title="No customers in this group" body="When customers match this group’s criteria they will appear here." action={<Link className="nf-btn is-primary" href={BASE}>Back to Customer Groups</Link>} />
        ) : (
          <>
            <div className={cx("nf-table-wrap", tableOnly)} style={{ boxShadow: "none", borderRadius: 0 }}>
              <table className="nf-table">
                <thead><tr>
                  <th style={{ width: 48 }}><Check on={allOnPage} mixed={!allOnPage && someOnPage} onChange={(on) => setSelected((sel) => { const n = new Set(sel); for (const c of pageRows) { if (on) n.add(c.id); else n.delete(c.id); } return n; })} label="Select everyone on this page" /></th>
                  <SortTh label="Name" k="name" sort={sort} onSort={(k) => setSort(toggleSort(sort, k))} />
                  <SortTh label="ID" k="id" sort={sort} onSort={(k) => setSort(toggleSort(sort, k))} />
                  <SortTh label="Type" k="type" sort={sort} onSort={(k) => setSort(toggleSort(sort, k))} />
                  <SortTh label="Join date" k="joinDate" sort={sort} onSort={(k) => setSort(toggleSort(sort, k))} />
                  <SortTh label="Last order" k="lastOrderDate" sort={sort} onSort={(k) => setSort(toggleSort(sort, k))} />
                  <SortTh label="Orders" k="orderCount" sort={sort} onSort={(k) => setSort(toggleSort(sort, k))} num />
                  <SortTh label="Lifetime" k="lifetimeSpend" sort={sort} onSort={(k) => setSort(toggleSort(sort, k))} num />
                  <SortTh label="Autoship" k="autoship" sort={sort} onSort={(k) => setSort(toggleSort(sort, k))} />
                  <SortTh label="Referred by" k="referredBy" sort={sort} onSort={(k) => setSort(toggleSort(sort, k))} />
                  <th style={{ width: 56 }}><span className="nf-sm">Msg</span></th>
                </tr></thead>
                <tbody>
                  {pageRows.map((c) => (
                    <tr key={c.id} className={cx(selected.has(c.id) && "is-selected")}>
                      <td><Check on={selected.has(c.id)} onChange={(on) => pick(c.id, on)} label={`Select ${c.name}`} /></td>
                      <td><div className="nf-row"><Avatar name={c.name} size={32} tone={c.tone} /><div><Link href={href({ customer: c.id })} className="nf-lead">{c.name}</Link><span className="nf-support">{c.favorite}</span></div></div></td>
                      <td>{c.id}</td>
                      <td><TypeBadge type={c.type} /></td>
                      <td>{fmtDate(c.joinDate)}</td>
                      <td>{fmtDate(c.lastOrderDate)}</td>
                      <td className="is-num">{num(c.orderCount)}</td>
                      <td className="is-num"><Money value={c.lifetimeSpend} /></td>
                      <td>{c.autoshipStatus ? <StatusBadge status={c.autoshipStatus} /> : <span className="nf-muted">None</span>}</td>
                      <td>{c.referredById ? <Link href={href({ customer: c.referredById })}>{c.referredBy}</Link> : c.referredBy}</td>
                      <td><button type="button" className="nf-btn is-text is-sm is-icon" aria-label={`Message ${c.name}`} onClick={() => onMessageSelected([c.id])}><EnvelopeSimple size={16} /></button></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Cards>
              {pageRows.map((c) => (
                <MCard key={c.id} selected={selected.has(c.id)}
                  head={<><div className="nf-row" style={{ minWidth: 0 }}><Avatar name={c.name} size={40} tone={c.tone} /><div style={{ minWidth: 0 }}><Link href={href({ customer: c.id })} className="nf-row-title" style={{ color: "var(--nf-text-brand)" }}>{c.name}</Link><div className="nf-row-meta">{c.id} · joined {fmtDate(c.joinDate)}</div></div></div><TypeBadge type={c.type} /></>}
                  foot={<><span>Message · Select</span><div className="nf-row"><button type="button" className="nf-btn is-text is-sm is-icon" aria-label={`Message ${c.name}`} onClick={() => onMessageSelected([c.id])}><EnvelopeSimple size={16} /></button><Check on={selected.has(c.id)} onChange={(on) => pick(c.id, on)} label={`Select ${c.name}`} /></div></>}>
                  <KV k="Last order" v={fmtDate(c.lastOrderDate)} />
                  <KV k="Orders · lifetime" v={<>{num(c.orderCount)} · <Money value={c.lifetimeSpend} /></>} />
                  <KV k="Autoship" v={c.autoshipStatus ? <StatusBadge status={c.autoshipStatus} /> : "None"} />
                  <KV k="Referred by" v={c.referredBy} />
                </MCard>
              ))}
            </Cards>
            <Pager page={cur} size={size} total={sorted.length} onPage={setPage} onSize={(n) => { setSize(n); setPage(1); }} />
          </>
        )}
      </Card>
    </>
  );
}

/* ───────── Customer profile ───────── */
function CustomerView({ p, group, href, meId, today, onMessage }: { p: CustomerProfile; group: CGroupRow | null; href: (p: Record<string, string | null>) => string; meId: string; today: string; onMessage: () => void }) {
  const c = p.customer;
  const [notes, setNotes] = useState<LogEntry[]>([]);
  const [showAll, setShowAll] = useState(false);
  const orders = showAll ? p.orders : p.orders.slice(0, 5);
  const crumbs = [{ label: "Organization", href: "/organization" }, { label: "Customer Groups", href: BASE }, ...(group ? [{ label: group.name, href: href({ customer: null }) }] : []), { label: c.name }];
  const addNote = (text: string) => setNotes((n) => [{ id: `n${n.length + 1}`, date: new Date().toISOString().slice(0, 10), kind: "note", title: "Note", body: text }, ...n]);
  const log = [...notes, ...p.log];
  const lastOrderDays = c.lastOrderDate ? Math.round((new Date(today + "T12:00:00Z").getTime() - new Date(c.lastOrderDate + "T12:00:00Z").getTime()) / 86400000) : null;

  return (
    <>
      <PageHead crumbs={crumbs} title={c.name} sub={`Customer ${c.id}`} actions={<button type="button" className="nf-btn is-primary" onClick={onMessage}><Envelope size={20} />Message</button>} />

      <Card>
        <div className={s.profileHead}>
          <Avatar name={c.name} size={48} tone={c.tone} />
          <div style={{ flex: 1, minWidth: 240 }}>
            <div className="nf-row is-wrap" style={{ gap: 8 }}>
              <h2 className={s.profileName}>{c.name}</h2>
              <TypeBadge type={c.type} />
              {p.autoship && <StatusBadge status={p.autoship.status} />}
              {lastOrderDays != null && lastOrderDays > 45 && <Badge tone="warning" dot>No order in {num(lastOrderDays)} days</Badge>}
            </div>
            <div className={s.profileMeta} style={{ marginTop: 8 }}>
              <span>ID <b>{c.id}</b></span>
              <span>Joined <b>{fmtDate(c.joinDate)}</b></span>
              <span>Sponsor {p.sponsorId === meId ? <b>You</b> : <Link href={`/organization/distributors?member=${p.sponsorId}`}>{p.sponsorName ?? "—"}</Link>}</span>
              <span>Referred by {c.referredById ? <Link href={href({ customer: c.referredById })}>{p.referredByName ?? "—"}</Link> : <b>—</b>}</span>
              <span>Market <b>{c.market}</b></span>
            </div>
          </div>
        </div>
      </Card>

      <div className="nf-grid-2">
        <Card title="Contact information">
          <dl className="nf-kv">
            <dt>Email</dt><dd><a href={`mailto:${c.email}`} className="nf-row" style={{ gap: 6, justifyContent: "flex-end" }}><EnvelopeSimple size={16} />{c.email}</a></dd>
            <dt>Phone</dt><dd><a href={`tel:${c.phone.replace(/[^\d+]/g, "")}`} className="nf-row" style={{ gap: 6, justifyContent: "flex-end" }}><Phone size={16} />{c.phone}</a></dd>
            <dt>Market</dt><dd>{c.market}</dd>
          </dl>
        </Card>
        <Card title="Address" sub="Billing and shipping">
          <dl className="nf-kv">
            <dt>Street</dt><dd>{c.address.line1}</dd>
            <dt>City</dt><dd>{c.address.city}, {c.address.state} {c.address.zip}</dd>
            <dt>Country</dt><dd>{c.address.country}</dd>
          </dl>
        </Card>
        <Card title="Buying summary">
          <dl className="nf-kv">
            <dt>Orders</dt><dd>{num(c.orderCount)}</dd>
            <dt>Lifetime spend</dt><dd><Money value={c.lifetimeSpend} /></dd>
            <dt>Last order</dt><dd>{fmtDate(c.lastOrderDate)}{lastOrderDays != null ? <span className="nf-muted nf-regular"> · {num(lastOrderDays)} days ago</span> : ""}</dd>
            <dt>Buys most</dt><dd>{p.favoriteProduct}</dd>
            <dt>Has referred</dt><dd>{num(p.referred.length)} customer{p.referred.length === 1 ? "" : "s"}</dd>
          </dl>
        </Card>
        <Card title="Autoship">
          {p.autoship ? (
            <dl className="nf-kv">
              <dt>Product</dt><dd>{p.autoship.qty > 1 ? `${p.autoship.qty} × ` : ""}{p.autoship.productName}</dd>
              <dt>Status</dt><dd><StatusBadge status={p.autoship.status} /></dd>
              <dt>Frequency</dt><dd>{p.autoship.frequency} · day {p.autoship.dayOfMonth}</dd>
              <dt>Next ship</dt><dd>{fmtDate(p.autoship.nextDate)}</dd>
              <dt>Last ship</dt><dd>{fmtDate(p.autoship.lastDate)}</dd>
              <dt>Amount</dt><dd><Money value={p.autoship.amount} /></dd>
              <dt>Successful orders</dt><dd>{p.autoship.successfulOrders}</dd>
            </dl>
          ) : <Empty title="No autoship" body={c.type === "Preferred" ? "Preferred pricing usually comes with an autoship. Worth a conversation." : "A Subscribe & Save order would move them to Preferred pricing."} />}
        </Card>
      </div>

      <Card flush title="Order history" sub={`${num(p.orders.length)} order${p.orders.length === 1 ? "" : "s"}${p.orders.length >= 25 ? " · most recent 25" : ""}`}
        actions={p.orders.length > 5 ? <button type="button" className="nf-btn is-line is-sm" onClick={() => setShowAll((v) => !v)}>{showAll ? "Show fewer" : `Show all ${num(p.orders.length)}`}</button> : undefined}>
        {p.orders.length === 0 ? <Empty title="No orders yet" body="Orders this customer places will show here with their items." /> : (
          <>
            <div className={cx("nf-table-wrap", tableOnly)} style={{ boxShadow: "none", borderRadius: 0 }}>
              <table className="nf-table">
                <thead><tr><th>Order</th><th>Date</th><th>Type</th><th>Items</th><th className="is-num">QV</th><th className="is-num">Total</th><th>Status</th><th>Shipping</th></tr></thead>
                <tbody>
                  {orders.map((o) => (
                    <tr key={o.id}>
                      <td className="nf-lead">{o.number}</td>
                      <td>{fmtDate(o.date)}</td>
                      <td>{o.type}</td>
                      <td>{o.items.map((i) => <div key={i.sku}>{i.qty}× {i.name}<span className="nf-support" style={{ display: "inline", marginLeft: 6 }}><Money value={i.price * i.qty} /></span></div>)}</td>
                      <td className="is-num">{num(o.qv)}</td>
                      <td className="is-num"><Money value={o.total} kind={o.status === "Returned" ? "refund" : undefined} /></td>
                      <td><StatusBadge status={o.status} /></td>
                      <td>{o.carrier ? <>{o.carrier}<span className="nf-support">{o.tracking}</span></> : <span className="nf-muted">—</span>}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Cards>
              {orders.map((o) => (
                <MCard key={o.id} head={<><div><div className="nf-row-title">{o.number}</div><div className="nf-row-meta">{fmtDate(o.date)} · {o.type}</div></div><StatusBadge status={o.status} /></>}>
                  <KV k="Items" v={<span style={{ fontWeight: 400 }}>{o.items.map((i) => `${i.qty}× ${i.name}`).join(", ")}</span>} />
                  <KV k="QV" v={num(o.qv)} />
                  <KV k="Total" v={<Money value={o.total} />} />
                  {o.carrier && <KV k="Shipping" v={`${o.carrier} · ${o.tracking}`} />}
                </MCard>
              ))}
            </Cards>
          </>
        )}
      </Card>

      <div className="nf-grid-2">
        <Card title="Customers they referred" sub={`${num(p.referred.length)} referral${p.referred.length === 1 ? "" : "s"}`}>
          {p.referred.length === 0 ? <p className="nf-helper">No referrals yet. Happy customers are the easiest ask.</p> : p.referred.map((r) => (
            <div className="nf-list-row" key={r.id}>
              <Avatar name={r.name} size={32} tone={r.tone} />
              <div style={{ flex: 1, minWidth: 0 }}><Link href={href({ customer: r.id })} className="nf-row-title" style={{ color: "var(--nf-text-brand)" }}>{r.name}</Link><div className="nf-row-meta">{r.type} · {num(r.orderCount)} order{r.orderCount === 1 ? "" : "s"} · joined {fmtDate(r.joinDate)}</div></div>
              <Money value={r.lifetimeSpend} />
            </div>
          ))}
        </Card>
        <Card title="Notes & communication log" sub="Alerts about this customer plus your private notes">
          <AddNote onAdd={addNote} placeholder={`Something to remember about ${c.first}`} />
          <div className="nf-divider" />
          <LogList entries={log} />
        </Card>
      </div>
    </>
  );
}

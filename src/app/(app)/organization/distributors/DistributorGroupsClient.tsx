"use client";
import { useMemo, useState } from "react";
import Link from "next/link";
import { ArrowDown, ArrowUp, CaretDown, CaretUp, Envelope, EnvelopeSimple, GearSix, MagnifyingGlass, Phone, Plus, Star, Trash, UsersThree, X } from "@phosphor-icons/react";
import { Avatar, Badge, Card, Empty, Money, PageHead, Progress, RankBadge, StatusBadge } from "@/components/ui";
import { RANKS, ACTIVE_PVQ } from "@/lib/data/compplan";
import type { Autoship, Order, Rep } from "@/lib/data/types";
import { cx, fmtDate, num } from "@/lib/format";
import { AddNote, Cards, Check, ComposeDrawer, KV, LogList, MCard, Modal, NoticeBar, Pager, SortTh, sortRows, tableOnly, toggleSort, useNotice, useUrlState, type LogEntry, type Recipient, type Sort } from "./shared";
import s from "./groups.module.css";

/* ───────── Props (compact records from the server) ───────── */
export interface GroupRow { id: string; key: string; name: string; kind: "distributor" | "personal"; description: string; memberIds: string[]; favorite: boolean; createdDate: string }
export interface MemberRow { id: string; name: string; rankIdx: number; joinDate: string; pvq: number; active: boolean; leg: "L" | "R" | "—"; level: number; lastOrderDate: string | null; tone: number; cancelled: boolean }
export interface CustomerLite { id: string; name: string; type: "Retail" | "Preferred"; joinDate: string; lastOrderDate: string | null; orderCount: number; lifetimeSpend: number; autoshipStatus: string | null; tone: number }
export interface SponsoredLite { id: string; name: string; rankIdx: number; active: boolean; leg: "L" | "R" | "—"; tone: number }
export interface MemberProfile { rep: Rep; sponsorName: string | null; placementName: string | null; autoship: Autoship | null; orders: Order[]; customers: CustomerLite[]; sponsored: SponsoredLite[]; log: LogEntry[] }
interface Props { groups: GroupRow[]; members: MemberRow[]; me: { id: string; name: string }; today: string; profile: MemberProfile | null; requestedMember: string | null }

type Tab = "distributor" | "personal";
const BASE = "/organization/distributors";
const slug = (t: string) => t.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || "group";
const legLabel = (l: MemberRow["leg"]) => (l === "L" ? "Left" : l === "R" ? "Right" : "—");

export function DistributorGroupsClient({ groups: initial, members, today, profile, requestedMember }: Props) {
  const { get, href, replace } = useUrlState();
  const tab: Tab = get("tab") === "personal" ? "personal" : "distributor";
  const groupKey = get("group");
  const memberId = get("member") ?? requestedMember;

  const [groups, setGroups] = useState<GroupRow[]>(initial);
  const [hidden, setHidden] = useState<string[]>([]);
  const [notice, setNotice] = useNotice();
  const [compose, setCompose] = useState<{ title: string; recipients: Recipient[] } | null>(null);
  const [manage, setManage] = useState<Tab | null>(null);
  const [add, setAdd] = useState<{ preselect: string[] } | null>(null);

  const memberById = useMemo(() => new Map(members.map((m) => [m.id, m])), [members]);
  const group = groupKey ? groups.find((g) => g.key === groupKey) ?? null : null;
  const personalGroups = groups.filter((g) => g.kind === "personal");

  const toggleFavorite = (key: string) => setGroups((gs) => gs.map((g) => (g.key === key ? { ...g, favorite: !g.favorite } : g)));
  const addToGroup = (key: string, ids: string[]) => {
    const g = groups.find((x) => x.key === key); if (!g) return;
    const fresh = ids.filter((id) => !g.memberIds.includes(id));
    setGroups((gs) => gs.map((x) => (x.key === key ? { ...x, memberIds: [...x.memberIds, ...fresh] } : x)));
    setNotice({ title: fresh.length ? `Added to ${g.name}` : `Already in ${g.name}`, body: fresh.length ? `${num(fresh.length)} distributor${fresh.length === 1 ? " is" : "s are"} now in this personal group.` : "No changes made." });
  };
  const createGroup = (name: string, ids: string[]) => {
    let key = "p-" + slug(name); let n = 2;
    while (groups.some((g) => g.key === key)) key = `p-${slug(name)}-${n++}`;
    setGroups((gs) => [...gs, { id: key, key, name, kind: "personal", description: "Hand-picked list — no rules", memberIds: ids, favorite: false, createdDate: today }]);
    setAdd(null);
    setNotice({ title: "Group added", body: `${name} is in your personal groups with ${num(ids.length)} member${ids.length === 1 ? "" : "s"}.` });
    if (!memberId && !groupKey) replace({ tab: "personal" }, { scroll: false });
  };
  const deleteGroup = (key: string) => {
    const g = groups.find((x) => x.key === key);
    setGroups((gs) => gs.filter((x) => x.key !== key));
    if (g) setNotice({ title: "Group deleted", body: `${g.name} was removed. The distributors in it are not affected.` });
  };
  const moveGroup = (key: string, dir: -1 | 1) => setGroups((gs) => {
    const kindOf = gs.find((g) => g.key === key)?.kind; if (!kindOf) return gs;
    const idx = gs.map((g, i) => (g.kind === kindOf ? i : -1)).filter((i) => i >= 0);
    const pos = idx.findIndex((i) => gs[i].key === key); const to = pos + dir;
    if (to < 0 || to >= idx.length) return gs;
    const out = gs.slice(); [out[idx[pos]], out[idx[to]]] = [out[idx[to]], out[idx[pos]]];
    return out;
  });

  const messageMembers = (ids: string[], title: string) => setCompose({ title, recipients: ids.map((id) => { const m = memberById.get(id); return { key: id, label: m?.name ?? id, meta: m ? RANKS[m.rankIdx].abbr : undefined }; }) });

  let body: React.ReactNode;
  let wide = false;
  if (memberId) {
    body = profile && profile.rep.id === memberId
      ? <MemberView key={memberId} p={profile} group={group} tab={tab} href={href} today={today} personalGroups={personalGroups} onMessage={() => messageMembers([memberId], `Message ${profile.rep.first}`)} onAddToGroup={(key) => addToGroup(key, [memberId])} onNewGroup={() => setAdd({ preselect: [memberId] })} />
      : <NotFound what="distributor" id={memberId} />;
  } else if (groupKey) {
    wide = true;
    const rows = group ? group.memberIds.map((id) => memberById.get(id)).filter((m): m is MemberRow => !!m) : [];
    body = group
      ? <GroupView key={group.key} group={group} rows={rows} tab={tab} href={href} onFavorite={() => toggleFavorite(group.key)} onMessageGroup={() => setCompose({ title: `Message ${group.name}`, recipients: [{ key: group.key, label: group.name, meta: `${num(rows.length)} members` }] })} onMessageSelected={(ids) => messageMembers(ids, `Message ${num(ids.length)} selected`)} onRemove={group.kind === "personal" ? (ids) => { setGroups((gs) => gs.map((g) => (g.key === group.key ? { ...g, memberIds: g.memberIds.filter((id) => !ids.includes(id)) } : g))); setNotice({ title: "Removed from group", body: `${num(ids.length)} distributor${ids.length === 1 ? "" : "s"} removed from ${group.name}.` }); } : undefined} />
      : <NotFound what="group" id={groupKey} />;
  } else {
    body = <ListView key={tab} tab={tab} groups={groups} hidden={hidden} href={href} onTab={(t) => replace({ tab: t === "personal" ? "personal" : null }, { scroll: false })} onFavorite={toggleFavorite} onManage={() => setManage(tab)} onAdd={() => setAdd({ preselect: [] })} onDelete={deleteGroup}
      onMessageAll={(keys) => { const chosen = keys.length ? groups.filter((g) => keys.includes(g.key)) : groups.filter((g) => g.key === "entire-team"); setCompose({ title: "Message all", recipients: chosen.map((g) => ({ key: g.key, label: g.name, meta: `${num(g.memberIds.length)} members` })) }); }} />;
  }

  return (
    <main className={cx("nf-main", wide && "is-wide")}>
      {notice && <NoticeBar notice={notice} onClose={() => setNotice(null)} />}
      {body}
      {compose && <ComposeDrawer title={compose.title} recipients={compose.recipients} onClose={() => setCompose(null)} onRemove={(key) => setCompose((c) => (c ? { ...c, recipients: c.recipients.filter((r) => r.key !== key) } : c))} />}
      {manage && <ManageModal tab={manage} groups={groups} hidden={hidden} onToggle={(key) => setHidden((h) => (h.includes(key) ? h.filter((k) => k !== key) : [...h, key]))} onMove={moveGroup} onDelete={deleteGroup} onClose={() => setManage(null)} />}
      {add && <AddGroupModal members={members} preselect={add.preselect} existing={personalGroups.map((g) => g.name.toLowerCase())} onSave={createGroup} onClose={() => setAdd(null)} />}
    </main>
  );
}

/* ───────── Not found ───────── */
function NotFound({ what, id }: { what: "distributor" | "group"; id: string }) {
  return (
    <>
      <PageHead crumbs={[{ label: "Organization", href: "/organization" }, { label: "Distributors", href: BASE }]} title="Distributors" />
      <Card>
        <Empty icon={<UsersThree size={24} />} title={what === "distributor" ? "Distributor not found" : "Group not found"} body={what === "distributor" ? `No distributor with ID ${id} is in your organization.` : `There is no group called “${id}”. It may have been removed.`} action={<Link className="nf-btn is-primary" href={BASE}>Back to Distributors</Link>} />
      </Card>
    </>
  );
}

/* ───────── View A/B — groups list ───────── */
function ListView({ tab, groups, hidden, href, onTab, onFavorite, onManage, onAdd, onDelete, onMessageAll }: { tab: Tab; groups: GroupRow[]; hidden: string[]; href: (p: Record<string, string | null>) => string; onTab: (t: Tab) => void; onFavorite: (key: string) => void; onManage: () => void; onAdd: () => void; onDelete: (key: string) => void; onMessageAll: (keys: string[]) => void }) {
  const [q, setQ] = useState("");
  const [onlyFav, setOnlyFav] = useState(false);
  const [sort, setSort] = useState<Sort>({ key: "", dir: "asc" });
  const [selected, setSelected] = useState<string[]>([]);
  const [confirm, setConfirm] = useState<string | null>(null);
  const isPersonal = tab === "personal";
  const visible = groups.filter((g) => g.kind === tab && !hidden.includes(g.key));
  const rows = visible.filter((g) => (!q || g.name.toLowerCase().includes(q.trim().toLowerCase())) && (!onlyFav || g.favorite));
  const sorted = sort.key ? sortRows(rows, sort, (g, k) => (k === "members" ? g.memberIds.length : k === "favorite" ? g.favorite : g.name)) : rows;
  const toggle = (key: string, on: boolean) => setSelected((sel) => (on ? [...sel, key] : sel.filter((k) => k !== key)));
  const groupHref = (g: GroupRow) => href({ group: g.key, tab: isPersonal ? "personal" : null });

  return (
    <>
      <PageHead crumbs={[{ label: "Organization", href: "/organization" }, { label: "Distributors" }]} title="Distributors" sub="System groups update from your organization every period. Personal groups are lists you build yourself."
        actions={<label className="nf-search" style={{ width: 280 }}><MagnifyingGlass size={20} /><input type="search" placeholder="Search groups" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search groups" /></label>} />
      <div className="nf-tabs" role="tablist">
        <button type="button" role="tab" aria-selected={!isPersonal} className={cx("nf-tab", !isPersonal && "is-active")} onClick={() => onTab("distributor")}>Distributor Groups</button>
        <button type="button" role="tab" aria-selected={isPersonal} className={cx("nf-tab", isPersonal && "is-active")} onClick={() => onTab("personal")}>Personal Groups</button>
      </div>
      <div className="nf-row is-between is-wrap">
        <div className="nf-row is-wrap">
          {isPersonal
            ? <button type="button" className="nf-btn is-primary" onClick={onAdd}><Plus size={20} />Add Group</button>
            : <button type="button" className="nf-btn is-primary" onClick={() => onMessageAll(selected)}><Envelope size={20} />{selected.length ? `Message ${num(selected.length)} selected` : "Message All"}</button>}
          <button type="button" className="nf-btn is-line" onClick={onManage}><GearSix size={20} />Manage Groups</button>
          {isPersonal && selected.length > 0 && <button type="button" className="nf-btn is-line" onClick={() => onMessageAll(selected)}><Envelope size={20} />Message {num(selected.length)} selected</button>}
        </div>
        <div className="nf-pills">
          <button type="button" className={cx("nf-pill", !onlyFav && "is-active")} onClick={() => setOnlyFav(false)}>All groups</button>
          <button type="button" className={cx("nf-pill", onlyFav && "is-active")} onClick={() => setOnlyFav(true)}><Star size={12} weight="fill" />Favorites</button>
        </div>
      </div>
      <Card flush title={isPersonal ? "Personal Groups" : "Distributor Groups"} sub={`${num(sorted.length)} of ${num(visible.length)} groups${selected.length ? ` · ${num(selected.length)} selected` : ""}`}>
        {sorted.length === 0 ? (
          q ? <Empty icon={<MagnifyingGlass size={24} />} title="No groups match your search" body="Try a different name, or clear the search to see every group." action={<button type="button" className="nf-btn is-primary" onClick={() => setQ("")}>Clear search</button>} />
            : onlyFav ? <Empty icon={<Star size={24} />} title="No favorites yet" body="Tap the star next to a group to keep it at hand." action={<button type="button" className="nf-btn is-primary" onClick={() => setOnlyFav(false)}>Show all groups</button>} />
            : isPersonal ? <Empty icon={<UsersThree size={24} />} title="No personal groups yet" body="Add a group to keep the people you message most in one place." action={<button type="button" className="nf-btn is-primary" onClick={onAdd}><Plus size={20} />Add Group</button>} />
            : <Empty icon={<UsersThree size={24} />} title="No groups are showing" body="Use Manage Groups to choose which groups appear here." action={<button type="button" className="nf-btn is-primary" onClick={onManage}>Manage Groups</button>} />
        ) : (
          <>
            <div className={cx("nf-table-wrap", tableOnly)} style={{ boxShadow: "none", borderRadius: 0 }}>
              <table className="nf-table">
                <thead><tr>
                  <th style={{ width: 48 }}><Check on={selected.length > 0 && selected.length === sorted.length} mixed={selected.length > 0 && selected.length < sorted.length} onChange={(on) => setSelected(on ? sorted.map((g) => g.key) : [])} label="Select all groups" /></th>
                  <th style={{ width: 48 }}><span className="nf-sm">Fav</span></th>
                  <SortTh label="Group" k="name" sort={sort} onSort={(k) => setSort(toggleSort(sort, k))} />
                  <SortTh label="Members" k="members" sort={sort} onSort={(k) => setSort(toggleSort(sort, k))} num />
                  <th style={{ width: isPersonal ? 180 : 120 }}>Actions</th>
                </tr></thead>
                <tbody>
                  {sorted.map((g) => (
                    <tr key={g.key} className={cx(selected.includes(g.key) && "is-selected")}>
                      <td><Check on={selected.includes(g.key)} onChange={(on) => toggle(g.key, on)} label={`Select ${g.name}`} /></td>
                      <td><button type="button" className={cx(s.star, g.favorite && s.isOn)} aria-pressed={g.favorite} aria-label={g.favorite ? `Remove ${g.name} from favorites` : `Add ${g.name} to favorites`} onClick={() => onFavorite(g.key)}><Star size={18} weight={g.favorite ? "fill" : "regular"} /></button></td>
                      <td><Link href={groupHref(g)} className="nf-lead">{g.name}</Link><span className="nf-support">{g.description}</span></td>
                      <td className="is-num">{num(g.memberIds.length)}</td>
                      <td>
                        <div className="nf-row" style={{ gap: 4 }}>
                          <button type="button" className="nf-btn is-text is-sm" onClick={() => onMessageAll([g.key])}><Envelope size={16} />Message</button>
                          {isPersonal && (confirm === g.key
                            ? <><button type="button" className="nf-btn is-destructive is-sm" onClick={() => { onDelete(g.key); setConfirm(null); }}>Confirm</button><button type="button" className="nf-btn is-line is-sm" onClick={() => setConfirm(null)}>Keep</button></>
                            : <button type="button" className="nf-btn is-text is-sm" aria-label={`Delete ${g.name}`} onClick={() => setConfirm(g.key)}><Trash size={16} />Delete</button>)}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Cards>
              {sorted.map((g) => (
                <MCard key={g.key} selected={selected.includes(g.key)}
                  head={<><div style={{ minWidth: 0 }}><Link href={groupHref(g)} className="nf-row-title" style={{ color: "var(--nf-text-brand)" }}>{g.name}</Link><div className="nf-row-meta">{g.description}</div></div><button type="button" className={cx(s.star, g.favorite && s.isOn)} aria-pressed={g.favorite} aria-label="Favorite" onClick={() => onFavorite(g.key)}><Star size={18} weight={g.favorite ? "fill" : "regular"} /></button></>}
                  foot={<><span>Select{isPersonal ? " · Delete" : ""}</span><div className="nf-row"><Check on={selected.includes(g.key)} onChange={(on) => toggle(g.key, on)} label={`Select ${g.name}`} />{isPersonal && <button type="button" className="nf-btn is-text is-sm" onClick={() => onDelete(g.key)}><Trash size={16} />Delete</button>}</div></>}>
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

/* ───────── View C/D — group members ───────── */
type Status = "" | "active" | "inactive";
function GroupView({ group, rows, tab, href, onFavorite, onMessageGroup, onMessageSelected, onRemove }: { group: GroupRow; rows: MemberRow[]; tab: Tab; href: (p: Record<string, string | null>) => string; onFavorite: () => void; onMessageGroup: () => void; onMessageSelected: (ids: string[]) => void; onRemove?: (ids: string[]) => void }) {
  const [fName, setFName] = useState(""); const [fId, setFId] = useState(""); const [fRank, setFRank] = useState(""); const [fFrom, setFFrom] = useState(""); const [fStatus, setFStatus] = useState<Status>("");
  const [adv, setAdv] = useState(false);
  const [sort, setSort] = useState<Sort>({ key: "name", dir: "asc" });
  const [page, setPage] = useState(1); const [size, setSize] = useState(20);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const upd = <T,>(set: (v: T) => void) => (v: T) => { set(v); setPage(1); };

  const filtered = useMemo(() => {
    const n = fName.trim().toLowerCase(), i = fId.trim().toLowerCase();
    return rows.filter((m) => (!n || m.name.toLowerCase().includes(n)) && (!i || m.id.toLowerCase().includes(i)) && (!fRank || m.rankIdx === Number(fRank)) && (!fFrom || m.joinDate >= fFrom) && (!fStatus || (fStatus === "active") === m.active));
  }, [rows, fName, fId, fRank, fFrom, fStatus]);
  const sorted = useMemo(() => sortRows(filtered, sort, (m, k) => (k === "rank" ? m.rankIdx : k === "id" ? m.id : k === "joinDate" ? m.joinDate : k === "pvq" ? m.pvq : k === "active" ? m.active : k === "leg" ? m.leg : k === "level" ? m.level : k === "lastOrderDate" ? m.lastOrderDate : m.name)), [filtered, sort]);
  const pages = Math.max(1, Math.ceil(sorted.length / size)); const cur = Math.min(page, pages);
  const pageRows = sorted.slice((cur - 1) * size, cur * size);
  const allOnPage = pageRows.length > 0 && pageRows.every((m) => selected.has(m.id));
  const someOnPage = pageRows.some((m) => selected.has(m.id));
  const filtersOn = !!(fName || fId || fRank || fFrom || fStatus);
  const clear = () => { setFName(""); setFId(""); setFRank(""); setFFrom(""); setFStatus(""); setPage(1); };
  const pick = (id: string, on: boolean) => setSelected((sel) => { const n = new Set(sel); if (on) n.add(id); else n.delete(id); return n; });
  const memberHref = (m: MemberRow) => href({ member: m.id });
  const ids = [...selected];
  const backHref = tab === "personal" ? `${BASE}?tab=personal` : BASE;

  return (
    <>
      <PageHead crumbs={[{ label: "Organization", href: "/organization" }, { label: "Distributors", href: backHref }, { label: group.name }]} title={group.name} sub={group.description}
        actions={<>
          <button type="button" className="nf-btn is-line" aria-pressed={group.favorite} onClick={onFavorite}><Star size={20} weight={group.favorite ? "fill" : "regular"} style={group.favorite ? { color: "var(--nf-yellow-600)" } : undefined} />{group.favorite ? "Favorite" : "Add to favorites"}</button>
          <button type="button" className="nf-btn is-primary" onClick={onMessageGroup}><Envelope size={20} />Message group</button>
        </>} />

      <Card title="Filter members" sub={group.kind === "personal" ? "A hand-picked list. Remove people from the table, or add more from any distributor profile." : "Membership is computed from the current qualification period."}>
        <div className={s.filterGrid}>
          <label className="nf-field"><span className="nf-label">Full name</span><input className="nf-input" value={fName} onChange={(e) => upd(setFName)(e.target.value)} placeholder="Start typing a name" /></label>
          <label className="nf-field"><span className="nf-label">Distributor ID</span><input className="nf-input" value={fId} onChange={(e) => upd(setFId)(e.target.value)} placeholder="D1234567" inputMode="text" /></label>
        </div>
        <div>
          <button type="button" className="nf-btn is-text is-sm" aria-expanded={adv} onClick={() => setAdv((a) => !a)}>Advanced filter {adv ? <CaretUp size={16} /> : <CaretDown size={16} />}</button>
        </div>
        {adv && (
          <div className={s.filterGrid3}>
            <label className="nf-field"><span className="nf-label">Rank</span><select className="nf-input" value={fRank} onChange={(e) => upd(setFRank)(e.target.value)}><option value="">All ranks</option>{RANKS.map((r) => <option key={r.idx} value={r.idx}>{r.name}</option>)}</select></label>
            <label className="nf-field"><span className="nf-label">Joined on or after</span><input type="date" className="nf-input" value={fFrom} onChange={(e) => upd(setFFrom)(e.target.value)} /></label>
            <label className="nf-field"><span className="nf-label">Status</span><select className="nf-input" value={fStatus} onChange={(e) => upd(setFStatus)(e.target.value as Status)}><option value="">All</option><option value="active">Active ({ACTIVE_PVQ}+ PV-Q)</option><option value="inactive">Inactive</option></select></label>
          </div>
        )}
        <div className="nf-row is-between is-wrap">
          <span className="nf-helper">{num(filtered.length)} of {num(rows.length)} members match{filtersOn ? "" : " · no filters applied"}</span>
          {filtersOn && <button type="button" className="nf-btn is-line is-sm" onClick={clear}><X size={16} />Clear filters</button>}
        </div>
      </Card>

      <Card flush title={`${num(sorted.length)} member${sorted.length === 1 ? "" : "s"}`} sub={selected.size ? `${num(selected.size)} selected` : "Select rows to message several people at once"}
        actions={<>
          {onRemove && <button type="button" className="nf-btn is-line" disabled={!selected.size} onClick={() => { onRemove(ids); setSelected(new Set()); }}><Trash size={20} />Remove</button>}
          <button type="button" className="nf-btn is-primary" disabled={!selected.size} onClick={() => onMessageSelected(ids)}><Envelope size={20} />Message selected{selected.size ? ` (${num(selected.size)})` : ""}</button>
        </>}>
        {selected.size > 0 && (
          <div className={s.bulkBar}>
            <span><b>{num(selected.size)}</b> selected{allOnPage && sorted.length > pageRows.length ? ` · all ${num(pageRows.length)} on this page` : ""}</span>
            <div className="nf-row" style={{ gap: 8 }}>
              {sorted.length > selected.size && <button type="button" className="nf-btn is-text is-sm" onClick={() => setSelected(new Set(sorted.map((m) => m.id)))}>Select all {num(sorted.length)}</button>}
              <button type="button" className="nf-btn is-text is-sm" onClick={() => setSelected(new Set())}>Clear</button>
            </div>
          </div>
        )}
        {sorted.length === 0 ? (
          filtersOn
            ? <Empty icon={<MagnifyingGlass size={24} />} title="No members match your filters" body="Try a different name or ID, or clear the filters to see everyone in this group." action={<button type="button" className="nf-btn is-primary" onClick={clear}>Clear filters</button>} />
            : <Empty icon={<UsersThree size={24} />} title="No members in this group" body={group.kind === "personal" ? "Open a distributor’s profile and choose Add to group to place them here." : "Nobody in your organization matches this group right now."} action={<Link className="nf-btn is-primary" href={backHref}>Back to Distributors</Link>} />
        ) : (
          <>
            <div className={cx("nf-table-wrap", tableOnly)} style={{ boxShadow: "none", borderRadius: 0 }}>
              <table className="nf-table">
                <thead><tr>
                  <th style={{ width: 48 }}><Check on={allOnPage} mixed={!allOnPage && someOnPage} onChange={(on) => setSelected((sel) => { const n = new Set(sel); for (const m of pageRows) { if (on) n.add(m.id); else n.delete(m.id); } return n; })} label="Select everyone on this page" /></th>
                  <SortTh label="Name" k="name" sort={sort} onSort={(k) => setSort(toggleSort(sort, k))} />
                  <SortTh label="ID" k="id" sort={sort} onSort={(k) => setSort(toggleSort(sort, k))} />
                  <SortTh label="Rank" k="rank" sort={sort} onSort={(k) => setSort(toggleSort(sort, k))} />
                  <SortTh label="Join date" k="joinDate" sort={sort} onSort={(k) => setSort(toggleSort(sort, k))} />
                  <SortTh label="PV-Q" k="pvq" sort={sort} onSort={(k) => setSort(toggleSort(sort, k))} num />
                  <SortTh label="Active" k="active" sort={sort} onSort={(k) => setSort(toggleSort(sort, k))} />
                  <SortTh label="Leg" k="leg" sort={sort} onSort={(k) => setSort(toggleSort(sort, k))} />
                  <SortTh label="Level" k="level" sort={sort} onSort={(k) => setSort(toggleSort(sort, k))} num />
                  <SortTh label="Last order" k="lastOrderDate" sort={sort} onSort={(k) => setSort(toggleSort(sort, k))} />
                  <th style={{ width: 56 }}><span className="nf-sm">Msg</span></th>
                </tr></thead>
                <tbody>
                  {pageRows.map((m) => (
                    <tr key={m.id} className={cx(selected.has(m.id) && "is-selected")}>
                      <td><Check on={selected.has(m.id)} onChange={(on) => pick(m.id, on)} label={`Select ${m.name}`} /></td>
                      <td><div className="nf-row"><Avatar name={m.name} size={32} tone={m.tone} /><div><Link href={memberHref(m)} className="nf-lead">{m.name}</Link>{m.cancelled && <span className="nf-support">Cancelled</span>}</div></div></td>
                      <td>{m.id}</td>
                      <td><RankBadge idx={m.rankIdx} /></td>
                      <td>{fmtDate(m.joinDate)}</td>
                      <td className="is-num">{num(m.pvq)}</td>
                      <td><StatusBadge status={m.active ? "Yes" : "No"} /></td>
                      <td>{legLabel(m.leg)}</td>
                      <td className="is-num">{m.level}</td>
                      <td>{fmtDate(m.lastOrderDate)}</td>
                      <td><button type="button" className="nf-btn is-text is-sm is-icon" aria-label={`Message ${m.name}`} onClick={() => onMessageSelected([m.id])}><EnvelopeSimple size={16} /></button></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Cards>
              {pageRows.map((m) => (
                <MCard key={m.id} selected={selected.has(m.id)}
                  head={<><div className="nf-row" style={{ minWidth: 0 }}><Avatar name={m.name} size={40} tone={m.tone} /><div style={{ minWidth: 0 }}><Link href={memberHref(m)} className="nf-row-title" style={{ color: "var(--nf-text-brand)" }}>{m.name}</Link><div className="nf-row-meta">{m.id} · Level {m.level} · {legLabel(m.leg)} leg</div></div></div><RankBadge idx={m.rankIdx} /></>}
                  foot={<><span>Message · Select</span><div className="nf-row"><button type="button" className="nf-btn is-text is-sm is-icon" aria-label={`Message ${m.name}`} onClick={() => onMessageSelected([m.id])}><EnvelopeSimple size={16} /></button><Check on={selected.has(m.id)} onChange={(on) => pick(m.id, on)} label={`Select ${m.name}`} /></div></>}>
                  <KV k="Join date" v={fmtDate(m.joinDate)} />
                  <KV k="PV-Q" v={num(m.pvq)} />
                  <KV k="Active" v={<StatusBadge status={m.active ? "Yes" : "No"} />} />
                  <KV k="Last order" v={fmtDate(m.lastOrderDate)} />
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

/* ───────── Member profile ───────── */
function MemberView({ p, group, tab, href, today, personalGroups, onMessage, onAddToGroup, onNewGroup }: { p: MemberProfile; group: GroupRow | null; tab: Tab; href: (p: Record<string, string | null>) => string; today: string; personalGroups: GroupRow[]; onMessage: () => void; onAddToGroup: (key: string) => void; onNewGroup: () => void }) {
  const r = p.rep;
  const [notes, setNotes] = useState<LogEntry[]>([]);
  const [menu, setMenu] = useState(false);
  const cur = RANKS[r.paidAsRankIdx];
  const next = RANKS[r.paidAsRankIdx + 1] ?? null;
  const reqs = next ? [
    { label: "Weak-leg QV (WKL-Q)", have: r.wklq, need: next.wklq, fmt: (n: number) => num(n) },
    { label: "Active PS on left leg", have: r.psActiveLeft, need: next.psLeft, fmt: String },
    { label: "Active PS on right leg", have: r.psActiveRight, need: next.psRight, fmt: String },
    ...(next.psActive ? [{ label: "Active PS total", have: r.psActive, need: next.psActive, fmt: String }] : []),
  ] : [];
  const progress = next ? reqs.reduce((a, q) => a + (q.need ? Math.min(1, q.have / q.need) : 1), 0) / reqs.length : 1;
  const inGroups = personalGroups.filter((g) => g.memberIds.includes(r.id));
  const backHref = tab === "personal" ? `${BASE}?tab=personal` : BASE;
  const crumbs = [{ label: "Organization", href: "/organization" }, { label: "Distributors", href: backHref }, ...(group ? [{ label: group.name, href: href({ member: null }) }] : []), { label: r.name }];
  const leg = r.path.startsWith("0") ? "Left" : r.path.startsWith("1") ? "Right" : "—";
  const addNote = (text: string) => setNotes((n) => [{ id: `n${n.length + 1}`, date: new Date().toISOString().slice(0, 10), kind: "note", title: "Note", body: text }, ...n]);
  const log = [...notes, ...p.log];

  return (
    <>
      <PageHead crumbs={crumbs} title={r.name} sub={`Distributor ${r.id}`}
        actions={<>
          <div className={s.menuWrap}>
            <button type="button" className="nf-btn is-line" aria-haspopup="menu" aria-expanded={menu} onClick={() => setMenu((m) => !m)}><Plus size={20} />Add to group<CaretDown size={16} /></button>
            {menu && (
              <div className={cx("nf-menu", s.menuPop)} role="menu">
                <div className="nf-menu-head">Your personal groups</div>
                {personalGroups.length === 0 && <div className="nf-menu-head">None yet</div>}
                {personalGroups.map((g) => <button type="button" role="menuitem" key={g.key} className="nf-menu-item" onClick={() => { setMenu(false); onAddToGroup(g.key); }}>{g.name}{g.memberIds.includes(r.id) && <span className="nf-row-meta">· already in</span>}</button>)}
                <div className="nf-divider" style={{ margin: "4px 0" }} />
                <button type="button" role="menuitem" className="nf-menu-item" onClick={() => { setMenu(false); onNewGroup(); }}><Plus size={16} />Create new group</button>
              </div>
            )}
          </div>
          <button type="button" className="nf-btn is-primary" onClick={onMessage}><Envelope size={20} />Message</button>
        </>} />

      <Card>
        <div className={s.profileHead}>
          <Avatar name={r.name} size={48} tone={r.tone} />
          <div style={{ flex: 1, minWidth: 240 }}>
            <div className="nf-row is-wrap" style={{ gap: 8 }}>
              <h2 className={s.profileName}>{r.name}</h2>
              <RankBadge idx={r.paidAsRankIdx} />
              <StatusBadge status={r.cancelled ? "Cancelled" : r.active ? "Active" : "No"} />
              {!r.cancelled && !r.active && <span className="nf-row-meta">Inactive · under {ACTIVE_PVQ} PV-Q</span>}
            </div>
            <div className={s.profileMeta} style={{ marginTop: 8 }}>
              <span>ID <b>{r.id}</b></span>
              <span>Joined <b>{fmtDate(r.joinDate)}</b></span>
              <span>Sponsor {r.sponsorId && p.sponsorName ? <Link href={`${BASE}?member=${r.sponsorId}`}>{p.sponsorName}</Link> : <b>—</b>}</span>
              <span>Placement {r.placementId && p.placementName ? <Link href={`${BASE}?member=${r.placementId}`}>{p.placementName}</Link> : <b>—</b>} {r.side && <b>({r.side === "L" ? "left" : "right"} side)</b>}</span>
              <span>Leg <b>{leg}</b></span>
              <span>Level <b>{r.level}</b> · Depth <b>{r.depth}</b></span>
              <span>Market <b>{r.market}</b></span>
            </div>
          </div>
        </div>
      </Card>

      <div className="nf-grid-2">
        <Card title="Contact information">
          <dl className="nf-kv">
            <dt>Email</dt><dd><a href={`mailto:${r.email}`} className="nf-row" style={{ gap: 6, justifyContent: "flex-end" }}><EnvelopeSimple size={16} />{r.email}</a></dd>
            <dt>Phone</dt><dd><a href={`tel:${r.phone.replace(/[^\d+]/g, "")}`} className="nf-row" style={{ gap: 6, justifyContent: "flex-end" }}><Phone size={16} />{r.phone}</a></dd>
            <dt>Language</dt><dd>{r.language}</dd>
            <dt>Market</dt><dd>{r.market}</dd>
          </dl>
        </Card>
        <Card title="Address">
          <dl className="nf-kv">
            <dt>Street</dt><dd>{r.address.line1}</dd>
            <dt>City</dt><dd>{r.address.city}, {r.address.state} {r.address.zip}</dd>
            <dt>Country</dt><dd>{r.address.country}</dd>
          </dl>
        </Card>
        <Card title="Qualification" sub={`Rolling 5-week period · ${fmtDate(today)}`}>
          <dl className="nf-kv">
            <dt>PV-Q</dt><dd>{num(r.pvq)}</dd>
            <dt>CV-Q</dt><dd>{num(r.cvq)}</dd>
            <dt>WKL-Q (weak leg)</dt><dd>{num(r.wklq)}</dd>
            <dt>Left / right leg QV</dt><dd>{num(r.lvq)} / {num(r.rvq)}</dd>
            <dt>Personally sponsored active L / R</dt><dd>{r.psActiveLeft} / {r.psActiveRight}</dd>
            <dt>Binary qualified</dt><dd><StatusBadge status={r.binaryQualified ? "Yes" : "No"} /></dd>
          </dl>
          <div className="nf-divider" />
          {next ? (
            <div className="nf-col">
              <div className="nf-row is-between"><span className="nf-row-title">Progress to {next.name}</span><span className="nf-row-meta">{Math.round(progress * 100)}%</span></div>
              <Progress value={progress} tone={progress >= 0.8 ? "success" : undefined} />
              <dl className="nf-kv" style={{ marginTop: 4 }}>
                {reqs.map((q) => <span key={q.label} style={{ display: "contents" }}><dt>{q.label}</dt><dd className={q.have >= q.need ? "nf-subtle" : undefined}>{q.fmt(q.have)} / {q.fmt(q.need)}</dd></span>)}
              </dl>
              <span className="nf-helper">Paid as {cur.name} now · highest {RANKS[r.highestRankIdx].name}</span>
            </div>
          ) : <span className="nf-helper">{cur.name} is the top rank in the plan.</span>}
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
              <dt>QV / CV</dt><dd>{num(p.autoship.qv)} / {num(p.autoship.cv)}</dd>
              <dt>Successful orders</dt><dd>{p.autoship.successfulOrders}</dd>
              <dt>Loyalty</dt><dd>{r.loyalty.status} · {r.loyalty.months} month{r.loyalty.months === 1 ? "" : "s"}</dd>
            </dl>
          ) : <Empty title="No autoship" body="This distributor is not on an autoship. A monthly order keeps them active without a reminder." />}
        </Card>
      </div>

      <Card flush title="Recent orders" sub="Their own orders and their customers’ orders · last 10">
        {p.orders.length === 0 ? <Empty title="No orders yet" body="Orders from this distributor and their customers will show here." /> : (
          <>
            <div className={cx("nf-table-wrap", tableOnly)} style={{ boxShadow: "none", borderRadius: 0 }}>
              <table className="nf-table">
                <thead><tr><th>Order</th><th>Date</th><th>Buyer</th><th>Type</th><th>Items</th><th className="is-num">QV</th><th className="is-num">Total</th><th>Status</th></tr></thead>
                <tbody>
                  {p.orders.map((o) => (
                    <tr key={o.id}>
                      <td className="nf-lead">{o.number}</td>
                      <td>{fmtDate(o.date)}</td>
                      <td>{o.buyerName}<span className="nf-support">{o.buyerType === "rep" ? "Distributor" : "Customer"}</span></td>
                      <td>{o.type}</td>
                      <td><span className={s.truncate}>{o.items.map((i) => `${i.qty}× ${i.name}`).join(", ")}</span></td>
                      <td className="is-num">{num(o.qv)}</td>
                      <td className="is-num"><Money value={o.total} kind={o.status === "Returned" ? "refund" : undefined} /></td>
                      <td><StatusBadge status={o.status} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Cards>
              {p.orders.map((o) => (
                <MCard key={o.id} head={<><div><div className="nf-row-title">{o.number}</div><div className="nf-row-meta">{fmtDate(o.date)} · {o.type}</div></div><StatusBadge status={o.status} /></>}>
                  <KV k="Buyer" v={o.buyerName} />
                  <KV k="Items" v={<span style={{ fontWeight: 400 }}>{o.items.map((i) => `${i.qty}× ${i.name}`).join(", ")}</span>} />
                  <KV k="QV" v={num(o.qv)} />
                  <KV k="Total" v={<Money value={o.total} />} />
                </MCard>
              ))}
            </Cards>
          </>
        )}
      </Card>

      <div className="nf-grid-2">
        <Card title="Customers they sponsor" sub={`${num(p.customers.length)} customer${p.customers.length === 1 ? "" : "s"}`}>
          {p.customers.length === 0 ? <p className="nf-helper">No personally sponsored customers yet.</p> : p.customers.slice(0, 8).map((c) => (
            <div className="nf-list-row" key={c.id}>
              <Avatar name={c.name} size={32} tone={c.tone} />
              <div style={{ flex: 1, minWidth: 0 }}><Link href={`/organization/customers?customer=${c.id}`} className="nf-row-title" style={{ color: "var(--nf-text-brand)" }}>{c.name}</Link><div className="nf-row-meta">{c.type} · {c.orderCount} order{c.orderCount === 1 ? "" : "s"} · last {fmtDate(c.lastOrderDate)}</div></div>
              <Money value={c.lifetimeSpend} />
            </div>
          ))}
          {p.customers.length > 8 && <span className="nf-helper">Showing 8 of {num(p.customers.length)}.</span>}
        </Card>
        <Card title="Personally sponsored distributors" sub={`${num(p.sponsored.length)} total · ${num(p.sponsored.filter((x) => x.active).length)} active`}>
          {p.sponsored.length === 0 ? <p className="nf-helper">Nobody enrolled yet.</p> : p.sponsored.slice(0, 8).map((x) => (
            <div className="nf-list-row" key={x.id}>
              <Avatar name={x.name} size={32} tone={x.tone} />
              <div style={{ flex: 1, minWidth: 0 }}><Link href={`${BASE}?member=${x.id}`} className="nf-row-title" style={{ color: "var(--nf-text-brand)" }}>{x.name}</Link><div className="nf-row-meta">{legLabel(x.leg)} leg · {x.active ? "Active" : "Inactive"}</div></div>
              <RankBadge idx={x.rankIdx} />
            </div>
          ))}
          {p.sponsored.length > 8 && <span className="nf-helper">Showing 8 of {num(p.sponsored.length)}.</span>}
        </Card>
      </div>

      <div className="nf-grid-2">
        <Card title="Personal groups" sub="Hand-picked lists this distributor is in">
          {inGroups.length === 0 ? <p className="nf-helper">Not in any of your personal groups. Use Add to group above.</p> : (
            <div className="nf-row is-wrap" style={{ gap: 8 }}>
              {inGroups.map((g) => <Link key={g.key} href={`${BASE}?tab=personal&group=${g.key}`}><Badge tone="brand">{g.name} · {num(g.memberIds.length)}</Badge></Link>)}
            </div>
          )}
        </Card>
        <Card title="Notes & communication log" sub="Alerts about this distributor plus your private notes">
          <AddNote onAdd={addNote} placeholder={`Something to remember about ${r.first}`} />
          <div className="nf-divider" />
          <LogList entries={log} />
        </Card>
      </div>
    </>
  );
}

/* ───────── Manage groups ───────── */
function ManageModal({ tab, groups, hidden, onToggle, onMove, onDelete, onClose }: { tab: Tab; groups: GroupRow[]; hidden: string[]; onToggle: (key: string) => void; onMove: (key: string, dir: -1 | 1) => void; onDelete: (key: string) => void; onClose: () => void }) {
  const rows = groups.filter((g) => g.kind === tab);
  const [confirm, setConfirm] = useState<string | null>(null);
  return (
    <Modal title="Manage groups" sub="Choose which groups show in the list and the order they appear in. Hidden groups keep working; you can show them again any time." onClose={onClose} width={640}>
      <div className="nf-table-wrap">
        <table className="nf-table">
          <thead><tr><th style={{ width: 88 }}>Order</th><th>Group</th><th className="is-num">Members</th><th>Show</th>{tab === "personal" && <th>Delete</th>}</tr></thead>
          <tbody>
            {rows.map((g, i) => (
              <tr key={g.key}>
                <td><div className="nf-row" style={{ gap: 4 }}><button type="button" className="nf-btn is-line is-icon is-sm" disabled={i === 0} aria-label={`Move ${g.name} up`} onClick={() => onMove(g.key, -1)}><ArrowUp size={14} /></button><button type="button" className="nf-btn is-line is-icon is-sm" disabled={i === rows.length - 1} aria-label={`Move ${g.name} down`} onClick={() => onMove(g.key, 1)}><ArrowDown size={14} /></button></div></td>
                <td><span className="nf-lead">{g.name}</span></td>
                <td className="is-num">{num(g.memberIds.length)}</td>
                <td><button type="button" role="switch" aria-checked={!hidden.includes(g.key)} aria-label={`Show ${g.name}`} className={cx("nf-toggle", !hidden.includes(g.key) && "is-on")} onClick={() => onToggle(g.key)}><span /></button></td>
                {tab === "personal" && <td>{confirm === g.key ? <div className="nf-row" style={{ gap: 4 }}><button type="button" className="nf-btn is-destructive is-sm" onClick={() => { onDelete(g.key); setConfirm(null); }}>Confirm</button><button type="button" className="nf-btn is-line is-sm" onClick={() => setConfirm(null)}>Keep</button></div> : <button type="button" className="nf-btn is-text is-sm" onClick={() => setConfirm(g.key)}><Trash size={16} />Delete</button>}</td>}
              </tr>
            ))}
            {rows.length === 0 && <tr><td colSpan={5}><Empty title="No groups here" body="Add a personal group from the Personal Groups tab." /></td></tr>}
          </tbody>
        </table>
      </div>
      <div className="nf-row" style={{ justifyContent: "flex-end" }}><button type="button" className="nf-btn is-primary" onClick={onClose}>Done</button></div>
    </Modal>
  );
}

/* ───────── Add group ───────── */
function AddGroupModal({ members, preselect, existing, onSave, onClose }: { members: MemberRow[]; preselect: string[]; existing: string[]; onSave: (name: string, ids: string[]) => void; onClose: () => void }) {
  const [name, setName] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [q, setQ] = useState("");
  const [picked, setPicked] = useState<Set<string>>(new Set(preselect));
  const list = useMemo(() => {
    const t = q.trim().toLowerCase();
    const base = members.filter((m) => !m.cancelled);
    return (t ? base.filter((m) => m.name.toLowerCase().includes(t) || m.id.toLowerCase().includes(t)) : base).slice(0, 50);
  }, [members, q]);
  const byId = useMemo(() => new Map(members.map((m) => [m.id, m])), [members]);
  const toggle = (id: string) => setPicked((p) => { const n = new Set(p); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const t = name.trim();
    if (!t) { setErr("Group name is required."); return; }
    if (existing.includes(t.toLowerCase())) { setErr("You already have a group with that name."); return; }
    onSave(t, [...picked]);
  };
  return (
    <Modal title="Add group" sub="A personal group is a hand-picked list. Pick members now or add them later from any profile." onClose={onClose}>
      <form className="nf-col" style={{ gap: 16 }} onSubmit={submit}>
        <label className="nf-field">
          <span className="nf-label">Group name</span>
          <input className={cx("nf-input", err && "is-error")} value={name} maxLength={60} autoFocus onChange={(e) => { setName(e.target.value); if (err) setErr(null); }} aria-invalid={!!err} placeholder="Launch call attendees" />
          <span className={cx("nf-helper", err && "is-error")}>{err ?? "Give your group a short, recognizable name."}</span>
        </label>
        <div className="nf-field">
          <span className="nf-label">Members <span className="nf-muted">· {num(picked.size)} selected</span></span>
          {picked.size > 0 && (
            <div className="nf-row is-wrap" style={{ gap: 8, marginBottom: 4 }}>
              {[...picked].slice(0, 6).map((id) => <span key={id} className={s.chip}><span>{byId.get(id)?.name ?? id}</span><button type="button" aria-label="Remove" onClick={() => toggle(id)}><X size={12} /></button></span>)}
              {picked.size > 6 && <span className={s.chip}><span>+{num(picked.size - 6)} more</span></span>}
            </div>
          )}
          <label className="nf-search" style={{ width: "100%" }}><MagnifyingGlass size={20} /><input type="search" placeholder="Search your organization by name or ID" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search distributors" /></label>
          <div className={s.pickList}>
            {list.map((m) => (
              <button type="button" key={m.id} className={s.pickRow} onClick={() => toggle(m.id)} aria-pressed={picked.has(m.id)}>
                <Check on={picked.has(m.id)} onChange={() => toggle(m.id)} label={`Select ${m.name}`} />
                <Avatar name={m.name} size={24} tone={m.tone} />
                <span style={{ flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{m.name} <span className="nf-muted nf-sm">{m.id}</span></span>
                <span className="nf-sm nf-muted">{RANKS[m.rankIdx].abbr}</span>
              </button>
            ))}
            {list.length === 0 && <div className="nf-helper" style={{ padding: 12 }}>No one matches “{q}”.</div>}
          </div>
          <span className="nf-helper">Showing the first {num(list.length)} matches.</span>
        </div>
        <div className="nf-row" style={{ justifyContent: "flex-end" }}>
          <button type="button" className="nf-btn is-line" onClick={onClose}>Cancel</button>
          <button type="submit" className="nf-btn is-primary">Save group</button>
        </div>
      </form>
    </Modal>
  );
}

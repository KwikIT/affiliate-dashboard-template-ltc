"use client";
// Port of AVA's /order-behalf page. Two tabs: order for someone in your downline (OBO), or enroll a new
// customer under a sponsor from your downline (EBO, POST /api/obo/enroll-link).
import { useEffect, useState } from "react";
import { MagnifyingGlass, ShoppingCartSimple, MapPin, UsersThree, CircleNotch, UserPlus } from "@phosphor-icons/react";
import { PageHead, Card, Avatar, Empty } from "@/components/ui";
import { cx } from "@/lib/format";
import { EnrollCustomer, type Province } from "./EnrollCustomer";
import { nameOf, useApi, type Member } from "./useApi";
import { SHOW_MOCK_FEATURES } from "@/lib/features";

interface Address { address1?: string | null; address2?: string | null; city?: string | null; provinceCode?: string | null; zip?: string | null; countryCode?: string | null }
interface Recipient { repDid: string; name: string; eligible: boolean; reason: string | null; hasWallet: boolean; hasShopifyCustomer: boolean; options: { address: Address | null; url: string }[] }

const formatAddress = (a: Address) => [a.address1, a.address2, a.city, a.provinceCode, a.zip, a.countryCode].filter(Boolean).join(", ");

function RecipientActions({ repDid }: { repDid: string }) {
  const load = useApi<Recipient>(`/api/obo/recipients/${encodeURIComponent(repDid)}`);
  const [idx, setIdx] = useState(0);

  if (load.state === "loading") return <p className="nf-row nf-sm nf-muted"><CircleNotch size={16} className="nf-spin" /> Checking this person…</p>;
  if (load.state === "error") return <p className="nf-sm" style={{ color: "var(--nf-text-danger)" }}>{load.status === 403 ? "This person isn't in your downline." : load.message}</p>;
  const r = load.data;
  if (!r.eligible) return <p className="nf-sm nf-muted">{r.reason ?? "This person can't be ordered for yet."}</p>;
  const chosen = r.options[Math.min(idx, r.options.length - 1)];

  return (
    <div style={{ display: "grid", gap: 12 }}>
      {!r.hasWallet && (
        <div className="nf-alert is-warning">
          <div><div className="nf-alert-title">No wallet on file</div><div className="nf-alert-body">The store will block checkout for {r.name} until they have a wallet.</div></div>
        </div>
      )}
      {r.options.length > 1 ? (
        <fieldset style={{ border: 0, padding: 0, margin: 0, display: "grid", gap: 8 }}>
          <legend className="nf-sm nf-muted" style={{ marginBottom: 8 }}>Ship to</legend>
          {r.options.map((o, i) => (
            <label key={i} className="nf-row nf-sm" style={{ cursor: "pointer", alignItems: "flex-start" }}>
              <input type="radio" name={`address-${repDid}`} checked={i === idx} onChange={() => setIdx(i)} />
              <MapPin size={16} /> <span>{o.address ? formatAddress(o.address) : "No saved address"}</span>
            </label>
          ))}
        </fieldset>
      ) : chosen?.address ? (
        <p className="nf-row nf-sm nf-muted"><MapPin size={14} /> {formatAddress(chosen.address)}</p>
      ) : null}
      <div>
        <button type="button" className="nf-btn is-primary" disabled={!chosen?.url} onClick={() => chosen && window.open(chosen.url, "_blank", "noopener,noreferrer")}>
          <ShoppingCartSimple size={16} /> Order for {r.name}
        </button>
      </div>
    </div>
  );
}

type Tab = "order" | "enroll";

export function OrderOnBehalfClient({ cnProvinces, me }: { cnProvinces: Province[]; me: { repDid: string; name: string } }) {
  const [tab, setTab] = useState<Tab>("order");
  return (
    <main className="nf-main">
      <PageHead
        title="Order on Behalf"
        sub={
          tab === "order"
            ? "Search your downline, then place a store order for them. You pay at the store checkout. Sign in to the store first, so the order records you as the payer."
            : "Sign up a new customer under you or someone in your downline. The store's enrollment opens with their details filled in."
        }
        crumbs={[{ label: "Orders", href: SHOW_MOCK_FEATURES ? "/orders" : undefined }, { label: "Order on Behalf" }]}
      />
      <div className="nf-tabs" role="tablist" style={{ marginBottom: 20 }}>
        <button type="button" role="tab" aria-selected={tab === "order"} className={cx("nf-tab", tab === "order" && "is-active")} onClick={() => setTab("order")}>
          <ShoppingCartSimple size={16} /> Order for someone
        </button>
        <button type="button" role="tab" aria-selected={tab === "enroll"} className={cx("nf-tab", tab === "enroll" && "is-active")} onClick={() => setTab("enroll")}>
          <UserPlus size={16} /> Enroll a customer
        </button>
      </div>
      {tab === "order" ? <OrderForSomeone /> : <EnrollCustomer cnProvinces={cnProvinces} me={me} />}
    </main>
  );
}

function OrderForSomeone() {
  const [input, setInput] = useState("");
  const [q, setQ] = useState("");
  const [selected, setSelected] = useState<string | null>(null);

  // Debounce, so typing doesn't fire a request per keystroke.
  useEffect(() => { const id = setTimeout(() => setQ(input.trim()), 300); return () => clearTimeout(id); }, [input]);

  const search = useApi<Member[]>(`/api/obo/search${q ? `?q=${encodeURIComponent(q)}` : ""}`);
  const members = search.state === "ok" ? search.data : [];
  const quickPicks = !q ? members.slice(0, 4) : [];

  return (
      <div style={{ display: "grid", gap: 16 }}>
        <label className="nf-search" style={{ width: "100%" }}>
          <MagnifyingGlass size={16} />
          <input placeholder="Search by name, email or RepDID" value={input} onChange={(e) => setInput(e.target.value)} aria-label="Search your downline" autoFocus />
        </label>

        {quickPicks.length > 0 && (
          <div>
            <p className="nf-sm nf-muted" style={{ marginBottom: 8 }}>Quick select</p>
            <div className="nf-pills">
              {quickPicks.map((m) => (
                <button key={m.repDid} type="button" className={cx("nf-pill", selected === m.repDid && "is-active")} onClick={() => setSelected(m.repDid)}>{nameOf(m)}</button>
              ))}
            </div>
          </div>
        )}

        {search.state === "error" ? (
          <Card><p className="nf-sm" style={{ color: "var(--nf-text-danger)" }}>{search.message}</p></Card>
        ) : search.state === "loading" ? (
          <Card><p className="nf-row nf-sm nf-muted"><CircleNotch size={16} className="nf-spin" /> Loading your downline…</p></Card>
        ) : members.length === 0 ? (
          <Card><Empty icon={<UsersThree size={24} />} title={q ? "No one found" : "No one in your downline yet"} body={q ? "Try another name, email or RepDID." : "Reps you enroll will show up here."} /></Card>
        ) : (
          <Card flush>
            <div style={{ padding: "0 20px" }}>
              {members.map((m) => {
                const open = selected === m.repDid;
                return (
                  <div key={m.repDid} className="nf-list-row" style={{ flexDirection: "column", alignItems: "stretch" }}>
                    <button type="button" onClick={() => setSelected(open ? null : m.repDid)} aria-expanded={open} className="nf-row" style={{ background: "none", border: 0, padding: 0, textAlign: "left", cursor: "pointer", gap: 12 }}>
                      <Avatar name={nameOf(m)} />
                      <span><span className="nf-row-title">{nameOf(m)}</span><br /><span className="nf-row-meta">{[m.repDid, m.email].filter(Boolean).join(" · ")}</span></span>
                    </button>
                    {open && <div style={{ padding: "12px 0 4px 44px" }}><RecipientActions repDid={m.repDid} /></div>}
                  </div>
                );
              })}
            </div>
          </Card>
        )}
      </div>
  );
}

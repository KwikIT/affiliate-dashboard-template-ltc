"use client";
// Enroll on behalf (EBO): pick a sponsor (you or someone in your downline), fill in the new customer, and
// open the store's enrollment with their details filled in. The customer becomes a rep only after they
// buy and sign up in the store; nothing here creates anyone in ByDesign.
//
// POST /api/obo/enroll-link checks the sponsor again on the server: 403 when they're outside your downline
// or their status doesn't allow sponsoring, 409 when the email already has an account (log in instead),
// 400 with per-field errors, 503 while the enrollment page isn't set up.
import { useEffect, useState } from "react";
import { MagnifyingGlass, CircleNotch, UserPlus, ArrowSquareOut, UserCircle } from "@phosphor-icons/react";
import { Card, Avatar, Empty } from "@/components/ui";
import { cx } from "@/lib/format";
import { nameOf, useApi, type Member } from "./useApi";

export interface Province { code: string; label: string }

type FieldError = "required" | "invalid" | "too_long";
type Sponsor = { repDid: string; name: string; self: boolean };

interface Form {
  firstName: string; lastName: string; email: string; phone: string;
  country: string; province: string; city: string; district: string; address1: string; address2: string; zip: string;
}

const EMPTY: Form = { firstName: "", lastName: "", email: "", phone: "", country: "CN", province: "", city: "", district: "", address1: "", address2: "", zip: "" };

// What to show under a field for each server error code.
const MESSAGES: Record<string, Partial<Record<FieldError, string>>> = {
  firstName: { required: "Enter a first name." },
  lastName: { required: "Enter a last name." },
  email: { required: "Enter an email.", invalid: "Enter a valid email, like name@example.com." },
  phone: { invalid: "Enter a mobile number, like 138 0013 8000, or with the country code, like +1 801 555 0100." },
  "address.country": { required: "Enter a country.", invalid: "Use the two-letter country code, like US." },
  "address.province": { required: "Choose a province.", invalid: "Choose a province from the list." },
  "address.city": { required: "Enter a city." },
  "address.address1": { required: "Enter a street address." },
};
const message = (field: string, code: FieldError) => MESSAGES[field]?.[code] ?? (code === "too_long" ? "This is too long." : code === "required" ? "This is required." : "Check this value.");

type Submit =
  | { state: "idle" }
  | { state: "sending" }
  | { state: "error"; title: string; body: string }
  | { state: "done"; url: string; customer: string; sponsor: string };

export function EnrollCustomer({ cnProvinces, me }: { cnProvinces: Province[]; me: { repDid: string; name: string } }) {
  const [sponsor, setSponsor] = useState<Sponsor>({ repDid: me.repDid, name: me.name, self: true });
  const [form, setForm] = useState<Form>(EMPTY);
  const [errors, setErrors] = useState<Record<string, FieldError>>({});
  const [submit, setSubmit] = useState<Submit>({ state: "idle" });
  const isCN = form.country.trim().toUpperCase() === "CN";

  const set = (key: keyof Form) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
    const value = e.target.value;
    setForm((f) => ({ ...f, [key]: value }));
  };

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSubmit({ state: "sending" });
    setErrors({});
    const customer = {
      firstName: form.firstName, lastName: form.lastName, email: form.email, phone: form.phone,
      address: { address1: form.address1, address2: form.address2, district: isCN ? form.district : "", city: form.city, province: form.province, zip: form.zip, country: form.country },
    };
    try {
      const res = await fetch("/api/obo/enroll-link", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ sponsorRepDid: sponsor.repDid, customer }) });
      const body = await res.json().catch(() => null);
      if (res.ok && typeof body?.url === "string") {
        setSubmit({ state: "done", url: body.url, customer: `${form.firstName} ${form.lastName}`.trim(), sponsor: sponsor.self ? "you" : sponsor.name });
        return;
      }
      if (res.status === 400 && body?.fields) {
        setErrors(body.fields);
        setSubmit({ state: "idle" });
        return;
      }
      setSubmit(
        res.status === 403
          ? { state: "error", title: "You can't enroll under this sponsor", body: `${sponsor.name} can't sponsor new customers: they're outside your downline or their account status doesn't allow it. Choose someone else.` }
          : res.status === 409
            ? { state: "error", title: "This email already has an account", body: `${form.email} is already registered. Ask them to log in instead of enrolling again.` }
          : res.status === 503
            ? { state: "error", title: "Enrollment isn't set up yet", body: "The store's enrollment page hasn't been connected to the back office. Try again later." }
            : { state: "error", title: "We couldn't create the enrollment link", body: body?.error?.message ?? "Something went wrong. Try again." },
      );
    } catch {
      setSubmit({ state: "error", title: "We couldn't create the enrollment link", body: "Could not reach the server. Try again." });
    }
  }

  if (submit.state === "done") {
    return (
      <Card>
        <div style={{ display: "grid", gap: 16 }}>
          <div className="nf-alert is-success">
            <div>
              <div className="nf-alert-title">Enrollment ready for {submit.customer}</div>
              <div className="nf-alert-body">
                Sponsored by {submit.sponsor}. Open it on this device, or hand the device to {submit.customer} to finish in the store.
                The link carries their details, so don&apos;t send it in chat or email.
              </div>
            </div>
          </div>
          <div className="nf-row" style={{ gap: 12, flexWrap: "wrap" }}>
            <button type="button" className="nf-btn is-primary" onClick={() => window.open(submit.url, "_blank", "noopener,noreferrer")}>
              <ArrowSquareOut size={16} /> Open enrollment
            </button>
            <button type="button" className="nf-btn is-line" onClick={() => { setForm(EMPTY); setErrors({}); setSubmit({ state: "idle" }); }}>
              Enroll another customer
            </button>
          </div>
        </div>
      </Card>
    );
  }

  const field = (key: keyof Form, path: string, label: string, props: React.InputHTMLAttributes<HTMLInputElement> = {}) => (
    <label className="nf-field">
      <span className="nf-label">{label}</span>
      <input className={cx("nf-input", errors[path] && "is-error")} value={form[key]} onChange={set(key)} aria-invalid={Boolean(errors[path])} {...props} />
      {errors[path] && <span className="nf-helper" style={{ color: "var(--nf-text-danger)" }}>{message(path, errors[path])}</span>}
    </label>
  );

  return (
    <form onSubmit={onSubmit} noValidate style={{ display: "grid", gap: 20 }}>
      <SponsorPicker me={me} sponsor={sponsor} onChange={(s) => { setSponsor(s); if (submit.state === "error") setSubmit({ state: "idle" }); }} />

      <Card title="Customer details" sub="They enroll as a customer. They become a rep only after they buy and sign up in the store.">
        <div style={{ display: "grid", gap: 20 }}>
          <div className="nf-grid-2">
            {field("firstName", "firstName", "First name", { autoComplete: "off" })}
            {field("lastName", "lastName", "Last name", { autoComplete: "off" })}
            {field("email", "email", "Email", { type: "email", autoComplete: "off" })}
            {field("phone", "phone", "Mobile phone", { type: "tel", autoComplete: "off", placeholder: isCN ? "138 0013 8000" : "+1 801 555 0100" })}
          </div>
          <div className="nf-divider" />
          <div className="nf-grid-2">
            <label className="nf-field">
              <span className="nf-label">Country</span>
              <select className={cx("nf-input", errors["address.country"] && "is-error")} value={isCN ? "CN" : "OTHER"} onChange={(e) => setForm((f) => ({ ...f, country: e.target.value === "CN" ? "CN" : "", province: "", district: "" }))}>
                <option value="CN">China</option>
                <option value="OTHER">Another country</option>
              </select>
            </label>
            {isCN ? (
              <label className="nf-field">
                <span className="nf-label">Province</span>
                <select className={cx("nf-input", errors["address.province"] && "is-error")} value={form.province} onChange={set("province")} aria-invalid={Boolean(errors["address.province"])}>
                  <option value="">Choose a province</option>
                  {cnProvinces.map((p) => <option key={p.code} value={p.code}>{p.label}</option>)}
                </select>
                {errors["address.province"] && <span className="nf-helper" style={{ color: "var(--nf-text-danger)" }}>{message("address.province", errors["address.province"])}</span>}
              </label>
            ) : (
              field("country", "address.country", "Country code", { placeholder: "US", maxLength: 2, style: { textTransform: "uppercase" } })
            )}
            {!isCN && field("province", "address.province", "State or province (optional)")}
            {field("city", "address.city", "City")}
            {isCN && field("district", "address.district", "District (optional)", { placeholder: "天河区" })}
            {field("address1", "address.address1", "Street address")}
            {field("address2", "address.address2", "Apartment, building (optional)")}
            {field("zip", "address.zip", "Postal code (optional)")}
          </div>
        </div>
      </Card>

      {submit.state === "error" && (
        <div className="nf-alert is-danger" role="alert">
          <div><div className="nf-alert-title">{submit.title}</div><div className="nf-alert-body">{submit.body}</div></div>
        </div>
      )}

      <div className="nf-row" style={{ gap: 12, flexWrap: "wrap" }}>
        <button type="submit" className="nf-btn is-primary" disabled={submit.state === "sending"}>
          {submit.state === "sending" ? <CircleNotch size={16} className="nf-spin" /> : <UserPlus size={16} />} Create enrollment link
        </button>
        <span className="nf-sm nf-muted">Sponsor: {sponsor.self ? `you (${sponsor.repDid})` : `${sponsor.name} (${sponsor.repDid})`}</span>
      </div>
    </form>
  );
}

// "Me" plus a search over the downline (the same list as Order for someone). The server re-checks the choice.
function SponsorPicker({ me, sponsor, onChange }: { me: { repDid: string; name: string }; sponsor: Sponsor; onChange: (s: Sponsor) => void }) {
  const [input, setInput] = useState("");
  const [q, setQ] = useState("");
  useEffect(() => { const id = setTimeout(() => setQ(input.trim()), 300); return () => clearTimeout(id); }, [input]);
  const search = useApi<Member[]>(sponsor.self && !input ? null : `/api/obo/search${q ? `?q=${encodeURIComponent(q)}` : ""}`);
  const members = search.state === "ok" ? search.data.slice(0, 8) : [];
  const [picking, setPicking] = useState(false);

  return (
    <Card title="Sponsor" sub="Who the new customer enrolls under: you, or someone in your downline.">
      <div style={{ display: "grid", gap: 12 }}>
        <div className="nf-pills">
          <button type="button" className={cx("nf-pill", sponsor.self && "is-active")} onClick={() => { onChange({ repDid: me.repDid, name: me.name, self: true }); setPicking(false); setInput(""); }}>
            <UserCircle size={16} /> Me
          </button>
          <button type="button" className={cx("nf-pill", !sponsor.self && "is-active")} onClick={() => setPicking(true)}>
            Someone in my downline
          </button>
        </div>
        {!sponsor.self && !picking && (
          <div className="nf-row" style={{ gap: 12 }}>
            <Avatar name={sponsor.name} />
            <span><span className="nf-row-title">{sponsor.name}</span><br /><span className="nf-row-meta">{sponsor.repDid}</span></span>
            <button type="button" className="nf-btn is-text is-sm" onClick={() => setPicking(true)}>Change</button>
          </div>
        )}
        {picking && (
          <>
            <label className="nf-search" style={{ width: "100%" }}>
              <MagnifyingGlass size={16} />
              <input placeholder="Search by name, email or RepDID" value={input} onChange={(e) => setInput(e.target.value)} aria-label="Search your downline for a sponsor" autoFocus />
            </label>
            {search.state === "error" ? (
              <p className="nf-sm" style={{ color: "var(--nf-text-danger)" }}>{search.message}</p>
            ) : search.state === "loading" ? (
              <p className="nf-row nf-sm nf-muted"><CircleNotch size={16} className="nf-spin" /> Loading your downline…</p>
            ) : members.length === 0 ? (
              <Empty title={q ? "No one found" : "No one in your downline yet"} body={q ? "Try another name, email or RepDID." : "You can still enroll the customer under yourself."} />
            ) : (
              <div>
                {members.map((m) => (
                  <button
                    key={m.repDid}
                    type="button"
                    className="nf-list-row"
                    onClick={() => { onChange({ repDid: m.repDid, name: nameOf(m), self: false }); setPicking(false); }}
                    style={{ width: "100%", background: "none", border: 0, textAlign: "left", cursor: "pointer", gap: 12 }}
                  >
                    <Avatar name={nameOf(m)} />
                    <span><span className="nf-row-title">{nameOf(m)}</span><br /><span className="nf-row-meta">{[m.repDid, m.email].filter(Boolean).join(" · ")}</span></span>
                  </button>
                ))}
              </div>
            )}
          </>
        )}
      </div>
    </Card>
  );
}

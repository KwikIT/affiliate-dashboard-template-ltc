"use client";
import { useCallback, useEffect, useState } from "react";
import { Plus, Storefront } from "@phosphor-icons/react";
import { Badge, Card, Empty, PageHead } from "@/components/ui";
import { cx } from "@/lib/format";

interface SecretStatus { source: "stored" | "env" | null; last4: string | null; updatedAt: string | null; updatedBy: string | null; undecryptable: boolean }
interface StoreView {
  key: string; shopDomain: string; source: "env" | "admin"; status: "active" | "disabled";
  market: string | null; shopName: string | null; currency: string | null; apiVersion: string; webhooks: number | null;
  adminToken: SecretStatus | null; webhookSecret: SecretStatus | null; createdAt: string | null; createdBy: string | null;
}
type Fields = Record<string, string>;
type Load = { state: "loading" } | { state: "error"; message: string } | { state: "ok"; stores: StoreView[] };

const EMPTY = { key: "", shopDomain: "", apiVersion: "", market: "", adminToken: "", webhookSecret: "" };

// Sends a JSON request to /api/admin/stores. The error body is { error: { message }, fields? }, safe to show.
async function send(url: string, method: string, body: unknown): Promise<{ ok: true; data: { store: StoreView } } | { ok: false; message: string; fields: Fields }> {
  try {
    const res = await fetch(url, { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const data = await res.json().catch(() => null);
    if (res.ok) return { ok: true, data };
    return { ok: false, message: data?.error?.message ?? "Something went wrong. Try again.", fields: data?.fields ?? {} };
  } catch {
    return { ok: false, message: "Could not reach the server. Try again.", fields: {} };
  }
}

function secretLabel(s: SecretStatus | null): string {
  if (!s || !s.source) return "Missing";
  if (s.undecryptable) return "Unreadable: set it again";
  return `•••• ${s.last4 ?? ""}${s.source === "env" ? " (env)" : ""}`;
}

export function StoresClient() {
  const [load, setLoad] = useState<Load>({ state: "loading" });
  const [adding, setAdding] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    try {
      const res = await fetch("/api/admin/stores", { cache: "no-store" });
      const data = await res.json().catch(() => null);
      setLoad(res.ok ? { state: "ok", stores: data.stores } : { state: "error", message: data?.error?.message ?? "Something went wrong. Try again." });
    } catch {
      setLoad({ state: "error", message: "Could not reach the server. Try again." });
    }
  }, []);
  useEffect(() => { void refresh(); }, [refresh]);

  return (
    <main className="nf-main">
      <PageHead
        title="Shopify stores"
        sub="The stores this dashboard reads orders from. Each order keeps its own store's currency."
        actions={!adding && <button type="button" className="nf-btn is-primary" onClick={() => { setAdding(true); setNotice(null); }}><Plus size={16} /> Add store</button>}
      />
      {notice && <div className="nf-alert is-success" role="status"><div className="nf-alert-body">{notice}</div></div>}
      {adding && <AddStore onCancel={() => setAdding(false)} onAdded={(s) => { setAdding(false); setNotice(`${s.shopName ?? s.shopDomain} is connected. Its orders are syncing now; this can take a few minutes.`); void refresh(); }} />}
      <Card title="Stores" flush>
        {load.state === "loading" && <div style={{ padding: 24 }}>Loading…</div>}
        {load.state === "error" && <div className="nf-alert is-danger" role="alert" style={{ margin: 16 }}><div className="nf-alert-body">{load.message}</div></div>}
        {load.state === "ok" && load.stores.length === 0 && <Empty icon={<Storefront size={32} />} title="No stores yet" body="Add a store to start reading its orders." />}
        {load.state === "ok" && load.stores.length > 0 && (
          <div className="nf-table-wrap" style={{ boxShadow: "none", borderRadius: 0 }}>
            <table className="nf-table">
              <thead><tr><th>Store</th><th>Key</th><th>Market</th><th>Currency</th><th>Admin token</th><th>Webhook secret</th><th>Webhooks</th><th>Status</th><th /></tr></thead>
              <tbody>{load.stores.map((s) => <StoreRow key={s.key} store={s} onChanged={refresh} />)}</tbody>
            </table>
          </div>
        )}
      </Card>
    </main>
  );
}

function StoreRow({ store, onChanged }: { store: StoreView; onChanged: () => Promise<void> }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [replacing, setReplacing] = useState(false);
  const isAdmin = store.source === "admin";

  async function toggle() {
    const next = store.status === "active" ? "disabled" : "active";
    if (next === "disabled" && !window.confirm(`Disable ${store.shopDomain}? Its webhooks are removed and new orders stop arriving. Orders already stored stay.`)) return;
    setBusy(true); setError(null);
    const result = await send(`/api/admin/stores/${store.key}`, "PATCH", { status: next });
    setBusy(false);
    if (!result.ok) setError(result.message); else await onChanged();
  }

  return (
    <>
      <tr>
        <td><span className="nf-lead">{store.shopName ?? store.shopDomain}</span><span className="nf-support">{store.shopDomain}</span></td>
        <td>{store.key}</td>
        <td>{store.market ?? "—"}</td>
        <td>{store.currency ?? "—"}</td>
        <td>{secretLabel(store.adminToken)}</td>
        <td>{secretLabel(store.webhookSecret)}</td>
        <td>{store.webhooks ?? "—"}</td>
        <td>
          {isAdmin
            ? <Badge tone={store.status === "active" ? "success" : "neutral"} dot>{store.status === "active" ? "Active" : "Disabled"}</Badge>
            : <Badge tone="info">From env</Badge>}
        </td>
        <td style={{ whiteSpace: "nowrap" }}>
          {isAdmin && <>
            <button type="button" className="nf-btn is-text is-sm" disabled={busy} onClick={() => setReplacing((v) => !v)}>Replace credentials</button>
            <button type="button" className="nf-btn is-text is-sm" disabled={busy} onClick={toggle}>{store.status === "active" ? "Disable" : "Enable"}</button>
          </>}
        </td>
      </tr>
      {(error || replacing) && (
        <tr><td colSpan={9} style={{ height: "auto", padding: 16 }}>
          {error && <div className="nf-alert is-danger" role="alert"><div className="nf-alert-body">{error}</div></div>}
          {replacing && <ReplaceSecrets store={store} onDone={async () => { setReplacing(false); await onChanged(); }} />}
        </td></tr>
      )}
    </>
  );
}

function Field({ label, name, value, onChange, error, hint, secret, placeholder }: { label: string; name: string; value: string; onChange: (v: string) => void; error?: string; hint?: string; secret?: boolean; placeholder?: string }) {
  return (
    <label className="nf-field">
      <span className="nf-label">{label}</span>
      <input className={cx("nf-input", error && "is-error")} name={name} value={value} placeholder={placeholder} onChange={(e) => onChange(e.target.value)}
        type={secret ? "password" : "text"} autoComplete="off" spellCheck={false} aria-invalid={Boolean(error)} />
      {error ? <span className="nf-helper" style={{ color: "var(--nf-text-danger)" }}>{error}</span> : hint && <span className="nf-helper">{hint}</span>}
    </label>
  );
}

function AddStore({ onCancel, onAdded }: { onCancel: () => void; onAdded: (s: StoreView) => void }) {
  const [form, setForm] = useState(EMPTY);
  const [fields, setFields] = useState<Fields>({});
  const [error, setError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const set = (k: keyof typeof EMPTY) => (v: string) => setForm((f) => ({ ...f, [k]: v }));

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setSending(true); setError(null); setFields({});
    const result = await send("/api/admin/stores", "POST", form);
    setSending(false);
    if (result.ok) { setForm(EMPTY); onAdded(result.data.store); return; }
    setFields(result.fields);
    if (!Object.keys(result.fields).length) setError(result.message);
  }

  return (
    <Card title="Add a store" sub="Use a custom app on the store with read_orders, read_customers, read_all_orders and read_products.">
      <form onSubmit={submit} className="nf-stack" style={{ display: "grid", gap: 16, maxWidth: 560 }}>
        <Field label="Key" name="key" value={form.key} onChange={set("key")} error={fields.key} hint="Short name, lowercase letters or digits, e.g. my or us." />
        <Field label="Store domain" name="shopDomain" value={form.shopDomain} onChange={set("shopDomain")} error={fields.shopDomain} placeholder="brand-my.myshopify.com" />
        <Field label="Market" name="market" value={form.market} onChange={set("market")} error={fields.market} hint="Optional label, e.g. MY." />
        <Field label="API version" name="apiVersion" value={form.apiVersion} onChange={set("apiVersion")} error={fields.apiVersion} hint="Leave empty to use the dashboard's default." placeholder="2026-10" />
        <Field label="Admin API access token" name="adminToken" value={form.adminToken} onChange={set("adminToken")} error={fields.adminToken} secret hint="Stored encrypted. Only its last 4 characters are shown again." />
        <Field label="API secret key" name="webhookSecret" value={form.webhookSecret} onChange={set("webhookSecret")} error={fields.webhookSecret} secret hint="The app's API secret key: Shopify signs the webhooks this page registers with it." />
        {error && <div className="nf-alert is-danger" role="alert"><div className="nf-alert-body">{error}</div></div>}
        <div className="nf-row" style={{ gap: 8 }}>
          <button type="submit" className="nf-btn is-primary" disabled={sending}>{sending ? "Connecting…" : "Connect store"}</button>
          <button type="button" className="nf-btn is-line" disabled={sending} onClick={onCancel}>Cancel</button>
        </div>
      </form>
    </Card>
  );
}

function ReplaceSecrets({ store, onDone }: { store: StoreView; onDone: () => Promise<void> }) {
  const [form, setForm] = useState({ adminToken: "", webhookSecret: "" });
  const [fields, setFields] = useState<Fields>({});
  const [error, setError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setSending(true); setError(null); setFields({});
    const result = await send(`/api/admin/stores/${store.key}`, "PATCH", form);
    setSending(false);
    if (result.ok) { await onDone(); return; }
    setFields(result.fields);
    if (!Object.keys(result.fields).length) setError(result.message);
  }

  return (
    <form onSubmit={submit} style={{ display: "grid", gap: 12, maxWidth: 560 }}>
      <Field label="New Admin API access token" name="adminToken" value={form.adminToken} onChange={(v) => setForm((f) => ({ ...f, adminToken: v }))} error={fields.adminToken} secret hint="Leave empty to keep the current one." />
      <Field label="New API secret key" name="webhookSecret" value={form.webhookSecret} onChange={(v) => setForm((f) => ({ ...f, webhookSecret: v }))} error={fields.webhookSecret} secret hint="Leave empty to keep the current one." />
      {error && <div className="nf-alert is-danger" role="alert"><div className="nf-alert-body">{error}</div></div>}
      <div><button type="submit" className="nf-btn is-primary is-sm" disabled={sending}>{sending ? "Saving…" : "Save"}</button></div>
    </form>
  );
}

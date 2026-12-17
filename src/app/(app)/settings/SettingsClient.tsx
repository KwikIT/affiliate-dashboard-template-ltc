"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { Check, Copy, User, Globe, Bank, BellRinging, FileText, LockKey, DeviceMobile, Desktop, ArrowSquareOut, Eye, EyeSlash } from "@phosphor-icons/react";
import { PageHead, Card, Badge, Avatar } from "@/components/ui";
import type { Address } from "@/lib/data/types";
import { money, fmtDate, fmtDateTime, cx } from "@/lib/format";
import s from "./settings.module.css";

/** From the designer's dashboard: const LANGS. */
const LANGS = ["English", "Español", "简体中文", "Français", "繁體中文", "日本語"];
const TIME_ZONES = [
  { id: "America/New_York", label: "Eastern (New York)" },
  { id: "America/Chicago", label: "Central (Chicago)" },
  { id: "America/Denver", label: "Mountain (Denver)" },
  { id: "America/Phoenix", label: "Mountain, no DST (Phoenix)" },
  { id: "America/Los_Angeles", label: "Pacific (Los Angeles)" },
  { id: "America/Anchorage", label: "Alaska" },
  { id: "Pacific/Honolulu", label: "Hawaii" },
  { id: "America/Mexico_City", label: "Mexico City" },
  { id: "Asia/Tokyo", label: "Tokyo" },
  { id: "Asia/Taipei", label: "Taipei" },
  { id: "Europe/Paris", label: "Paris" },
];

interface Me { id: string; name: string; first: string; last: string; email: string; phone: string; address: Address; language: string; market: string; joinDate: string; rank: string; sponsorName: string | null }
interface Payout { minCheck: number; fee: number; lastPayout: { amount: number; date: string | null } | null }

const SECTIONS = [
  { id: "profile", label: "Profile", Icon: User },
  { id: "site", label: "Replicated site", Icon: Globe },
  { id: "payout", label: "Payout method", Icon: Bank },
  { id: "notifications", label: "Notifications", Icon: BellRinging },
  { id: "tax", label: "Tax documents", Icon: FileText },
  { id: "security", label: "Security", Icon: LockKey },
  { id: "sessions", label: "Sessions", Icon: Desktop },
];

function useSaved(ms = 2500): [boolean, () => void] {
  const [on, setOn] = useState(false);
  useEffect(() => {
    if (!on) return;
    const t = setTimeout(() => setOn(false), ms);
    return () => clearTimeout(t);
  }, [on, ms]);
  return [on, () => setOn(true)];
}
function Saved({ on, label = "Saved" }: { on: boolean; label?: string }) {
  return on ? <span className={s.saved} role="status"><Check size={14} /> {label}</span> : null;
}

export function SettingsClient({ me, payout, today }: { me: Me; payout: Payout; today: string }) {
  const [active, setActive] = useState("profile");
  useEffect(() => {
    const els = SECTIONS.map((x) => document.getElementById(x.id)).filter(Boolean) as HTMLElement[];
    const io = new IntersectionObserver((entries) => {
      const hit = entries.filter((e) => e.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)[0];
      if (hit) setActive(hit.target.id);
    }, { rootMargin: "-80px 0px -60% 0px", threshold: 0 });
    els.forEach((el) => io.observe(el));
    return () => io.disconnect();
  }, []);

  // ── Profile
  const [profile, setProfile] = useState({ first: me.first, last: me.last, email: me.email, phone: me.phone, line1: me.address.line1, city: me.address.city, state: me.address.state, zip: me.address.zip, country: me.address.country, language: me.language, tz: "America/Denver" });
  const [profileErr, setProfileErr] = useState<Record<string, string>>({});
  const [profileSaved, flashProfile] = useSaved();
  const saveProfile = () => {
    const e: Record<string, string> = {};
    if (!profile.first.trim()) e.first = "Enter your first name.";
    if (!profile.last.trim()) e.last = "Enter your last name.";
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(profile.email)) e.email = "Enter a valid email address.";
    if (profile.phone.replace(/\D/g, "").length < 10) e.phone = "Enter a phone number with area code.";
    if (!profile.line1.trim()) e.line1 = "Enter your street address.";
    if (!profile.zip.trim()) e.zip = "Enter your postal code.";
    setProfileErr(e);
    if (Object.keys(e).length === 0) flashProfile();
  };

  // ── Replicated site
  const slug = `${me.first}${me.last}`.toLowerCase().replace(/[^a-z0-9]/g, "");
  const siteUrl = `https://newulife.com/${slug}`;
  const [copied, setCopied] = useState<string | null>(null);
  useEffect(() => { if (!copied) return; const t = setTimeout(() => setCopied(null), 1600); return () => clearTimeout(t); }, [copied]);
  const copy = async (key: string, text: string) => { try { await navigator.clipboard?.writeText(text); } catch { /* no clipboard */ } setCopied(key); };

  // ── Payout
  const [method, setMethod] = useState<"deposit" | "check">("deposit");
  const [payoutSaved, flashPayout] = useSaved();

  // ── Notifications
  const [prefs, setPrefs] = useState<Record<string, { email: boolean; sms: boolean }>>({
    commission: { email: true, sms: false },
    orders: { email: true, sms: true },
    signups: { email: true, sms: true },
    autoship: { email: true, sms: true },
    rank: { email: true, sms: false },
    system: { email: true, sms: false },
    digest: { email: true, sms: false },
  });
  const [prefSaved, flashPref] = useSaved(1800);
  const toggle = (key: string, ch: "email" | "sms") => { setPrefs((p) => ({ ...p, [key]: { ...p[key], [ch]: !p[key][ch] } })); flashPref(); };

  // ── Tax
  const year = Number(today.slice(0, 4));
  const taxDocs = [
    { year: year - 1, form: "1099-NEC", issued: `${year}-01-28`, status: "Available" },
    { year: year - 2, form: "1099-NEC", issued: `${year - 1}-01-27`, status: "Available" },
    { year: year - 3, form: "1099-NEC", issued: `${year - 2}-01-29`, status: "Available" },
  ];
  const [taxNote, setTaxNote] = useState<string | null>(null);

  // ── Security
  const [pw, setPw] = useState({ current: "", next: "", confirm: "" });
  const [pwErr, setPwErr] = useState<Record<string, string>>({});
  const [showPw, setShowPw] = useState(false);
  const [pwSaved, flashPw] = useSaved(4000);
  const [twoFactor, setTwoFactor] = useState(true);
  const [tfSaved, flashTf] = useSaved(1800);
  const strength = (p: string) => [p.length >= 8, /[A-Z]/.test(p), /[a-z]/.test(p), /\d/.test(p), /[^A-Za-z0-9]/.test(p)].filter(Boolean).length;
  const changePassword = () => {
    const e: Record<string, string> = {};
    if (!pw.current) e.current = "Enter your current password.";
    if (pw.next.length < 8) e.next = "Use at least 8 characters.";
    else if (strength(pw.next) < 3) e.next = "Mix upper and lower case letters with a number or symbol.";
    if (pw.next && pw.current && pw.next === pw.current) e.next = "Choose a password you have not used here before.";
    if (pw.confirm !== pw.next) e.confirm = "The two passwords do not match.";
    setPwErr(e);
    if (Object.keys(e).length === 0) { setPw({ current: "", next: "", confirm: "" }); flashPw(); }
  };

  // ── Sessions
  const [sessions, setSessions] = useState([
    { id: "s1", device: "MacBook Pro · Safari", location: "Lehi, UT", last: today + "T15:42:00Z", current: true, mobile: false },
    { id: "s2", device: "iPhone · New U Life app", location: "Lehi, UT", last: today + "T08:10:00Z", current: false, mobile: true },
    { id: "s3", device: "Windows · Chrome", location: "Salt Lake City, UT", last: new Date(new Date(today + "T12:00:00Z").getTime() - 3 * 86400000).toISOString(), current: false, mobile: false },
  ]);
  const [sessionNote, setSessionNote] = useState<string | null>(null);
  const signOut = (id: string) => { setSessions((xs) => xs.filter((x) => x.id !== id)); setSessionNote("That device is signed out. It will need your password to sign in again."); };
  const signOutAll = () => { setSessions((xs) => xs.filter((x) => x.current)); setSessionNote("All other devices are signed out."); };

  const field = (key: keyof typeof profile, label: string, opts: { type?: string; full?: boolean; placeholder?: string } = {}) => (
    <label className={cx("nf-field", opts.full && s.full)}>
      <span className="nf-label">{label}</span>
      <input className={cx("nf-input", profileErr[key] && "is-error")} type={opts.type ?? "text"} value={profile[key]} placeholder={opts.placeholder} onChange={(e) => setProfile((p) => ({ ...p, [key]: e.target.value }))} />
      {profileErr[key] && <span className="nf-helper is-error">{profileErr[key]}</span>}
    </label>
  );

  const nav = (mobile?: boolean) => (
    <nav className={mobile ? s.mobileNav : s.nav} aria-label="Settings sections">
      {SECTIONS.map((x) => mobile
        ? <a key={x.id} href={`#${x.id}`} className={cx("nf-pill", active === x.id && "is-active")} onClick={() => setActive(x.id)}><x.Icon size={14} /> {x.label}</a>
        : <a key={x.id} href={`#${x.id}`} className={cx(s.navBtn, active === x.id && s.isActive)} onClick={() => setActive(x.id)}><x.Icon size={18} /> {x.label}</a>)}
    </nav>
  );

  return (
    <main className="nf-main">
      <PageHead title="Settings" sub="Your profile, payout details, notifications and account security." />
      <div className={s.layout}>
        {nav()}
        <div className={s.stack}>
          {nav(true)}

          {/* ── Profile ─────────────────────────────────── */}
          <div id="profile" className={s.section}>
            <Card title="Profile" sub="How you appear across the back office and on your replicated site." actions={<Saved on={profileSaved} />}>
              <div className="nf-row is-wrap" style={{ gap: 16 }}>
                <Avatar name={me.name} size={48} />
                <div className="nf-col" style={{ gap: 2 }}>
                  <span className="nf-row-title">{me.name}</span>
                  <span className="nf-row-meta">ID {me.id} · {me.rank} · Joined {fmtDate(me.joinDate)}{me.sponsorName ? ` · Sponsored by ${me.sponsorName}` : ""}</span>
                </div>
              </div>
              <div className={s.form}>
                {field("first", "First name")}
                {field("last", "Last name")}
                {field("email", "Email", { type: "email" })}
                {field("phone", "Phone", { type: "tel" })}
                {field("line1", "Street address", { full: true })}
                {field("city", "City")}
                {field("state", "State or region")}
                {field("zip", "Postal code")}
                <label className="nf-field"><span className="nf-label">Country</span><input className="nf-input" value={profile.country} readOnly aria-readonly="true" /><span className="nf-helper">Your market is set at enrollment. Contact support to change it.</span></label>
                <label className="nf-field">
                  <span className="nf-label">Language</span>
                  <select className="nf-input" value={profile.language} onChange={(e) => setProfile((p) => ({ ...p, language: e.target.value }))}>
                    {LANGS.map((l) => <option key={l} value={l}>{l}</option>)}
                  </select>
                </label>
                <label className="nf-field">
                  <span className="nf-label">Time zone</span>
                  <select className="nf-input" value={profile.tz} onChange={(e) => setProfile((p) => ({ ...p, tz: e.target.value }))}>
                    {TIME_ZONES.map((z) => <option key={z.id} value={z.id}>{z.label}</option>)}
                  </select>
                  <span className="nf-helper">Commission periods run Saturday to Friday, Mountain Time, whatever you choose here.</span>
                </label>
              </div>
              <div className="nf-row is-wrap">
                <button type="button" className="nf-btn is-primary" onClick={saveProfile}>Save profile</button>
                <button type="button" className="nf-btn is-text" onClick={() => { setProfile({ first: me.first, last: me.last, email: me.email, phone: me.phone, line1: me.address.line1, city: me.address.city, state: me.address.state, zip: me.address.zip, country: me.address.country, language: me.language, tz: "America/Denver" }); setProfileErr({}); }}>Reset</button>
              </div>
            </Card>
          </div>

          {/* ── Replicated site ────────────────────────── */}
          <div id="site" className={s.section}>
            <Card title="Replicated site" sub="Customers who enroll or order through this link are placed with you.">
              <div className="nf-row is-wrap">
                <div className={s.urlBox} style={{ flex: "1 1 280px" }}>
                  <Globe size={18} style={{ color: "var(--nf-icon-contrast)", flexShrink: 0 }} />
                  <code>{siteUrl}</code>
                  <button type="button" className="nf-btn is-line is-sm" onClick={() => copy("site", siteUrl)}>{copied === "site" ? <><Check size={16} /> Copied</> : <><Copy size={16} /> Copy</>}</button>
                </div>
                <a href={siteUrl} target="_blank" rel="noreferrer" className="nf-btn is-text"><ArrowSquareOut size={20} /> Preview</a>
              </div>
              <div className="nf-grid-2">
                <div className="nf-col" style={{ gap: 4 }}>
                  <span className="nf-row-title">Enrollment link</span>
                  <div className={s.urlBox}><code>{siteUrl}/join</code><button type="button" className="nf-btn is-text is-sm" onClick={() => copy("join", `${siteUrl}/join`)}>{copied === "join" ? "Copied" : "Copy"}</button></div>
                </div>
                <div className="nf-col" style={{ gap: 4 }}>
                  <span className="nf-row-title">Shop link</span>
                  <div className={s.urlBox}><code>{siteUrl}/shop</code><button type="button" className="nf-btn is-text is-sm" onClick={() => copy("shop", `${siteUrl}/shop`)}>{copied === "shop" ? "Copied" : "Copy"}</button></div>
                </div>
              </div>
              <span className="nf-row-meta">Your site name follows your legal name. To use a different name, send a request from <Link href="/support">Help & Support</Link>.</span>
            </Card>
          </div>

          {/* ── Payout ─────────────────────────────────── */}
          <div id="payout" className={s.section}>
            <Card title="Payout method" sub="Weekly commissions are paid the Friday after the period closes." actions={<Saved on={payoutSaved} />}>
              <div className="nf-col" style={{ gap: 8 }}>
                <div className={cx(s.method, method === "deposit" && s.isSelected)} role="radio" aria-checked={method === "deposit"} tabIndex={0} onClick={() => setMethod("deposit")} onKeyDown={(e) => e.key === "Enter" && setMethod("deposit")}>
                  <span className={s.radio} />
                  <span className="nf-icon-tile"><Bank size={20} /></span>
                  <div className={s.prefBody}><span className={s.prefTitle}>Direct deposit</span><span className={s.prefMeta}>Checking account ending ••1234 · Mountain America Credit Union</span></div>
                  <Badge tone="success" dot>Verified</Badge>
                </div>
                <div className={cx(s.method, method === "check" && s.isSelected)} role="radio" aria-checked={method === "check"} tabIndex={0} onClick={() => setMethod("check")} onKeyDown={(e) => e.key === "Enter" && setMethod("check")}>
                  <span className={s.radio} />
                  <span className="nf-icon-tile is-neutral"><FileText size={20} /></span>
                  <div className={s.prefBody}><span className={s.prefTitle}>Paper check</span><span className={s.prefMeta}>Mailed to {me.address.line1}, {me.address.city}, {me.address.state} {me.address.zip}</span></div>
                </div>
              </div>
              <dl className="nf-kv">
                <dt>Minimum payout</dt><dd>{money(payout.minCheck)}</dd>
                <dt>Processing fee per payout</dt><dd>{money(payout.fee)}</dd>
                <dt>Balances under the minimum</dt><dd>Carry forward</dd>
                {payout.lastPayout && <><dt>Last payout</dt><dd>{money(payout.lastPayout.amount)}{payout.lastPayout.date ? ` · ${fmtDate(payout.lastPayout.date)}` : ""}</dd></>}
              </dl>
              <div className="nf-row is-wrap">
                <button type="button" className="nf-btn is-primary" onClick={flashPayout}>Save payout method</button>
                <Link href="/commissions" className="nf-btn is-text">View commission summary</Link>
              </div>
            </Card>
          </div>

          {/* ── Notifications ─────────────────────────── */}
          <div id="notifications" className={s.section}>
            <Card title="Notification preferences" sub="Alerts always show in the back office. Choose what also reaches your inbox or phone." actions={<Saved on={prefSaved} />}>
              <div>
                <div className={s.pref} style={{ minHeight: 40, padding: "0 0 8px" }}>
                  <div className={s.prefBody} />
                  <span className="nf-row-meta" style={{ width: 56, textAlign: "center" }}>Email</span>
                  <span className="nf-row-meta" style={{ width: 56, textAlign: "center" }}>SMS</span>
                </div>
                {[
                  { key: "commission", title: "Commissions", meta: "Period committed, payout sent, projected earnings" },
                  { key: "orders", title: "Orders", meta: "Customer and distributor orders in your team" },
                  { key: "signups", title: "Signups", meta: "New customers and distributors" },
                  { key: "autoship", title: "Autoship", meta: "Declined cards, upcoming ship dates, New U Rewards status" },
                  { key: "rank", title: "Rank changes", meta: "Your rank and advancements in your first three levels" },
                  { key: "system", title: "System", meta: "Plan updates and maintenance" },
                  { key: "digest", title: "Weekly digest", meta: "One summary every Saturday morning" },
                ].map((p) => (
                  <div key={p.key} className={s.pref}>
                    <div className={s.prefBody}><span className={s.prefTitle}>{p.title}</span><span className={s.prefMeta}>{p.meta}</span></div>
                    <span style={{ width: 56, display: "flex", justifyContent: "center" }}><button type="button" className={cx("nf-toggle", prefs[p.key].email && "is-on")} role="switch" aria-checked={prefs[p.key].email} aria-label={`${p.title} by email`} onClick={() => toggle(p.key, "email")}><span /></button></span>
                    <span style={{ width: 56, display: "flex", justifyContent: "center" }}><button type="button" className={cx("nf-toggle", prefs[p.key].sms && "is-on")} role="switch" aria-checked={prefs[p.key].sms} aria-label={`${p.title} by SMS`} onClick={() => toggle(p.key, "sms")}><span /></button></span>
                  </div>
                ))}
              </div>
              <span className="nf-row-meta">SMS goes to {me.phone}. Message and data rates may apply.</span>
            </Card>
          </div>

          {/* ── Tax documents ─────────────────────────── */}
          <div id="tax" className={s.section}>
            <Card title="Tax documents" sub="Forms are issued by the end of January for the previous calendar year." flush>
              <div className="nf-table-wrap" style={{ borderRadius: 0, boxShadow: "none" }}>
                <table className="nf-table">
                  <thead><tr><th>Tax year</th><th>Form</th><th>Issued</th><th>Status</th><th className="is-num"></th></tr></thead>
                  <tbody>
                    {taxDocs.map((d) => (
                      <tr key={d.year}>
                        <td><span className="nf-lead">{d.year}</span></td>
                        <td>{d.form}</td>
                        <td>{fmtDate(d.issued)}</td>
                        <td><Badge tone="success" dot>{d.status}</Badge></td>
                        <td className="is-num"><button type="button" className="nf-btn is-text is-sm" onClick={() => setTaxNote(`Your ${d.year} ${d.form} is being prepared as a PDF. It opens in a new tab in the live back office.`)}>Download</button></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div style={{ padding: 20, display: "flex", flexDirection: "column", gap: 12 }}>
                {taxNote && <div className="nf-alert is-info"><Check size={20} style={{ color: "var(--nf-icon-info)" }} /><div><div className="nf-alert-title">Preparing your download</div><div className="nf-alert-body">{taxNote}</div></div></div>}
                <dl className="nf-kv">
                  <dt>Taxpayer ID on file</dt><dd>SSN ending ••6789</dd>
                  <dt>W-9 status</dt><dd>Received {fmtDate(me.joinDate)}</dd>
                </dl>
                <span className="nf-row-meta">To update your taxpayer information, submit a new W-9 from <Link href="/resources#forms">Resources › Forms</Link>.</span>
              </div>
            </Card>
          </div>

          {/* ── Security ─────────────────────────────── */}
          <div id="security" className={s.section}>
            <Card title="Security" sub="Keep your account yours.">
              <div className="nf-grid-2">
                <div className="nf-col" style={{ gap: 16 }}>
                  <span className="nf-row-title">Change password</span>
                  {pwSaved && <div className="nf-alert is-success"><Check size={20} style={{ color: "var(--nf-icon-success)" }} /><div><div className="nf-alert-title">Your password is updated</div><div className="nf-alert-body">Other devices stay signed in until you sign them out below.</div></div></div>}
                  <label className="nf-field"><span className="nf-label">Current password</span><input className={cx("nf-input", pwErr.current && "is-error")} type={showPw ? "text" : "password"} value={pw.current} autoComplete="current-password" onChange={(e) => setPw((p) => ({ ...p, current: e.target.value }))} />{pwErr.current && <span className="nf-helper is-error">{pwErr.current}</span>}</label>
                  <label className="nf-field"><span className="nf-label">New password</span><input className={cx("nf-input", pwErr.next && "is-error")} type={showPw ? "text" : "password"} value={pw.next} autoComplete="new-password" onChange={(e) => setPw((p) => ({ ...p, next: e.target.value }))} />
                    <span className={cx("nf-helper", pwErr.next && "is-error")}>{pwErr.next ?? "At least 8 characters, with upper and lower case letters and a number or symbol."}</span>
                    {pw.next && <div className="nf-row" style={{ gap: 4 }}>{[1, 2, 3, 4, 5].map((n) => <span key={n} style={{ flex: 1, height: 4, borderRadius: 999, background: strength(pw.next) >= n ? (strength(pw.next) >= 4 ? "var(--nf-bg-success-default)" : strength(pw.next) >= 3 ? "var(--nf-bg-warning-default)" : "var(--nf-bg-error-default)") : "var(--nf-bg-muted)" }} />)}</div>}
                  </label>
                  <label className="nf-field"><span className="nf-label">Confirm new password</span><input className={cx("nf-input", pwErr.confirm && "is-error")} type={showPw ? "text" : "password"} value={pw.confirm} autoComplete="new-password" onChange={(e) => setPw((p) => ({ ...p, confirm: e.target.value }))} />{pwErr.confirm && <span className="nf-helper is-error">{pwErr.confirm}</span>}</label>
                  <div className="nf-row is-wrap">
                    <button type="button" className="nf-btn is-primary" onClick={changePassword}>Update password</button>
                    <button type="button" className="nf-btn is-text" onClick={() => setShowPw((v) => !v)}>{showPw ? <><EyeSlash size={20} /> Hide</> : <><Eye size={20} /> Show</>} passwords</button>
                  </div>
                </div>
                <div className="nf-col" style={{ gap: 16 }}>
                  <span className="nf-row-title">Two-step verification</span>
                  <div className={s.pref} style={{ borderBottom: 0, padding: 0 }}>
                    <span className="nf-icon-tile is-success"><DeviceMobile size={20} /></span>
                    <div className={s.prefBody}><span className={s.prefTitle}>Text message code</span><span className={s.prefMeta}>Sent to {me.phone} when you sign in on a new device</span></div>
                    <button type="button" className={cx("nf-toggle", twoFactor && "is-on")} role="switch" aria-checked={twoFactor} aria-label="Two-step verification" onClick={() => { setTwoFactor((v) => !v); flashTf(); }}><span /></button>
                  </div>
                  <Saved on={tfSaved} label={twoFactor ? "Two-step verification is on" : "Two-step verification is off"} />
                  <div className="nf-divider" />
                  <span className="nf-row-title">Sign-in email</span>
                  <span className="nf-row-meta">{me.email}. Your sign-in email follows your profile email.</span>
                </div>
              </div>
            </Card>
          </div>

          {/* ── Sessions ─────────────────────────────── */}
          <div id="sessions" className={s.section}>
            <Card title="Sessions" sub="Devices signed in to your account." actions={sessions.length > 1 && <button type="button" className="nf-btn is-line is-sm" onClick={signOutAll}>Sign out other devices</button>}>
              <div>
                {sessions.map((x) => (
                  <div key={x.id} className={s.pref}>
                    <span className={cx("nf-icon-tile", !x.current && "is-neutral")}>{x.mobile ? <DeviceMobile size={20} /> : <Desktop size={20} />}</span>
                    <div className={s.prefBody}>
                      <span className={s.prefTitle}>{x.device}{x.current && <> <Badge tone="brand">This device</Badge></>}</span>
                      <span className={s.prefMeta}>{x.location} · {x.current ? "Active now" : `Last active ${fmtDateTime(x.last)}`}</span>
                    </div>
                    {!x.current && <button type="button" className="nf-btn is-text is-sm" onClick={() => signOut(x.id)}>Sign out</button>}
                  </div>
                ))}
              </div>
              {sessionNote && <div className="nf-alert is-success"><Check size={20} style={{ color: "var(--nf-icon-success)" }} /><div className="nf-alert-body">{sessionNote}</div></div>}
            </Card>
          </div>
        </div>
      </div>
    </main>
  );
}

"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { MagnifyingGlass, Bell, List, SignOut, User, Gear, CaretDown } from "@phosphor-icons/react";
import { initials } from "@/lib/format";
import type { SearchEntry } from "./AppShell";
import { SHOW_MOCK_FEATURES } from "@/lib/features";

export function Header({ me, unread, onMenu, search, onLogout }: { me: { name: string; id: string; rankName: string }; unread: number; onMenu: () => void; search: SearchEntry[]; onLogout: () => void }) {
  const [q, setQ] = useState("");
  const [open, setOpen] = useState(false);
  const [menu, setMenu] = useState(false);
  const router = useRouter();
  const wrap = useRef<HTMLDivElement>(null);
  const avatarBtn = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const onDoc = (e: MouseEvent) => { if (!wrap.current?.contains(e.target as Node)) { setOpen(false); setMenu(false); } };
    document.addEventListener("mousedown", onDoc); return () => document.removeEventListener("mousedown", onDoc);
  }, []);
  // Escape closes the account menu and hands focus back to the avatar button.
  useEffect(() => {
    if (!menu) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") { setMenu(false); avatarBtn.current?.focus(); } };
    document.addEventListener("keydown", onKey); return () => document.removeEventListener("keydown", onKey);
  }, [menu]);
  const results = q.trim().length >= 2 ? search.filter((s) => (s.name + " " + s.id + " " + s.meta).toLowerCase().includes(q.trim().toLowerCase())).slice(0, 8) : [];
  return (
    <header className="nf-header" ref={wrap}>
      <div className="nf-row" style={{ flex: 1, minWidth: 0 }}>
        <button type="button" className="nf-chrome-btn nf-mobile-only" onClick={onMenu} aria-label="Open menu"><List size={20} /></button>
        {SHOW_MOCK_FEATURES && <div style={{ position: "relative", flex: "0 1 448px", minWidth: 0 }}>
          <div className="nf-search" role="search">
            <MagnifyingGlass size={20} />
            <input value={q} onChange={(e) => { setQ(e.target.value); setOpen(true); }} onFocus={() => setOpen(true)} placeholder="Search people, orders, IDs" aria-label="Search" />
          </div>
          {open && q.trim().length >= 2 && (
            <div className="nf-menu" style={{ position: "absolute", top: 40, left: 0, right: 0, zIndex: 30 }}>
              <div className="nf-menu-head">{results.length ? `${results.length} result${results.length === 1 ? "" : "s"}` : "No matches"}</div>
              {results.map((r) => (
                <button key={r.href + r.id} type="button" className="nf-menu-item" onClick={() => { setOpen(false); setQ(""); router.push(r.href); }}>
                  <span className="nf-avatar is-24">{initials(r.name)}</span>
                  <span style={{ display: "flex", flexDirection: "column", minWidth: 0 }}><span style={{ fontWeight: 600 }}>{r.name}</span><span className="nf-row-meta">{r.meta}</span></span>
                  <span className="nf-row-meta" style={{ marginLeft: "auto" }}>{r.id}</span>
                </button>
              ))}
            </div>
          )}
        </div>}
      </div>
      <div className="nf-row" style={{ gap: 8 }}>
        {SHOW_MOCK_FEATURES && <Link href="/alerts" className="nf-chrome-btn" aria-label={`Alerts, ${unread} unread`}>
          <Bell size={20} />
          {unread > 0 && <span style={{ position: "absolute", top: 6, right: 6, width: 8, height: 8, borderRadius: 999, background: "var(--nf-bg-error-default)", boxShadow: "0 0 0 2px var(--nf-bg-subtle)" }} />}
        </Link>}
        <div style={{ position: "relative" }}>
          <button ref={avatarBtn} type="button" className="nf-row" style={{ gap: 8, border: 0, background: "transparent", padding: 0 }} onClick={() => setMenu((m) => !m)} aria-haspopup="menu" aria-expanded={menu}>
            <span className="nf-avatar-tile"><div>{initials(me.name)}</div></span>
            <span className="nf-desktop-only" style={{ display: "flex", flexDirection: "column", alignItems: "flex-start", lineHeight: 1.3 }}>
              <span style={{ fontSize: 14, fontWeight: 600, color: "var(--nf-text-primary)" }}>{me.name}</span>
              <span style={{ fontSize: 12, fontWeight: 400, color: "var(--nf-text-contrast)" }}>{me.rankName ? `${me.rankName} · ${me.id}` : me.id}</span>
            </span>
            <CaretDown size={14} className="nf-desktop-only" style={{ color: "var(--nf-icon-contrast)" }} />
          </button>
          {menu && (
            <div className="nf-menu" role="menu" style={{ position: "absolute", right: 0, top: 44, zIndex: 30 }}>
              <div className="nf-menu-head">Signed in as {me.name}</div>
              {SHOW_MOCK_FEATURES && <Link href="/settings" className="nf-menu-item" role="menuitem"><User size={18} /> My profile</Link>}
              {SHOW_MOCK_FEATURES && <Link href="/settings" className="nf-menu-item" role="menuitem"><Gear size={18} /> Settings</Link>}
              <button type="button" className="nf-menu-item" role="menuitem" onClick={onLogout}><SignOut size={18} /> Sign out</button>
            </div>
          )}
        </div>
      </div>
    </header>
  );
}

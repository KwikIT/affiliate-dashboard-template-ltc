"use client";
import { useRef, useState } from "react";
import { Sidebar } from "./Sidebar";
import { Header } from "./Header";

export interface SearchEntry { name: string; id: string; meta: string; href: string }

export function AppShell({ me, unread, alertCount, search, children }: { me: { name: string; id: string; rankName: string }; unread: number; alertCount: number; search: SearchEntry[]; children: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  // Sign-out is a real form post: the route redirects on to the IdP to end the NewULife session too.
  const logout = useRef<HTMLFormElement>(null);
  return (
    <div className="nf-shell">
      <Sidebar open={open} onClose={() => setOpen(false)} alertCount={alertCount} />
      {open && <div className="nf-scrim nf-mobile-only" onClick={() => setOpen(false)} style={{ zIndex: 65 }} />}
      <div className="nf-main-col">
        <Header me={me} unread={unread} onMenu={() => setOpen(true)} search={search} onLogout={() => logout.current?.requestSubmit()} />
        <form ref={logout} method="post" action="/api/auth/logout" hidden />
        {children}
      </div>
    </div>
  );
}

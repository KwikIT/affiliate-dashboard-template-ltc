"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { CaretDown, ArrowLineLeft, X } from "@phosphor-icons/react";
import { VISIBLE_NAV as NAV } from "./nav";
import { NavIcon } from "./NavIcon";
import { cx } from "@/lib/format";

export function Sidebar({ open, onClose, alertCount }: { open: boolean; onClose: () => void; alertCount: number }) {
  const pathname = usePathname();
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  useEffect(() => {
    // open the group that owns the current route
    const next: Record<string, boolean> = {};
    for (const g of NAV) for (const it of g.items) if (it.children && (pathname === it.href || pathname.startsWith(it.href + "/"))) next[it.href] = true;
    setExpanded((e) => ({ ...e, ...next }));
  }, [pathname]);
  useEffect(() => { onClose(); /* close drawer on navigation */ // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pathname]);
  const isActive = (href: string) => pathname === href || (href !== "/dashboard" && pathname.startsWith(href + "/"));
  return (
    <aside className={cx("nf-sidebar", open && "is-open")} aria-label="Primary navigation">
      <div className="nf-sidebar-brand">
        <Link href="/dashboard" className="nf-row" style={{ gap: 9, minWidth: 0, textDecoration: "none" }}>
          <img src="/assets/newulife-logomark-plain.svg" alt="New U Life" style={{ display: "block", height: 26, width: "auto", flexShrink: 0 }} />
          <span className="nf-brand-text" style={{ display: "flex", flexDirection: "column", gap: 1, minWidth: 0 }}>
            <span style={{ fontWeight: 800, fontSize: 17, lineHeight: 1, color: "var(--nf-text-primary)", letterSpacing: "0.04em" }}>DASH</span>
            <span style={{ fontWeight: 500, fontSize: 9, lineHeight: 1.2, color: "var(--nf-text-contrast)", letterSpacing: "0.08em", textTransform: "uppercase" }}>New U Life</span>
          </span>
        </Link>
        <button type="button" className="nf-mobile-only" onClick={onClose} aria-label="Close menu" style={{ border: 0, background: "transparent", color: "var(--nf-icon-contrast)", display: "inline-flex" }}><X size={18} /></button>
        <ArrowLineLeft size={16} className="nf-desktop-only nf-nav-caret" style={{ color: "var(--nf-icon-contrast)" }} />
      </div>
      <div className="nf-sidebar-divider"><div /></div>
      <nav className="nf-sidebar-nav">
        {NAV.map((group, gi) => (
          <div key={gi} className="nf-nav-group" style={gi === NAV.length - 1 ? { marginTop: "auto" } : undefined}>
            {group.items.map((it) => {
              const active = isActive(it.href);
              const hasChildren = !!it.children?.length;
              const isOpen = hasChildren && (expanded[it.href] ?? active);
              const count = it.href === "/alerts" ? alertCount : it.count;
              return (
                <div key={it.href} className="nf-col" style={{ gap: 2 }}>
                  {hasChildren ? (
                    <button type="button" className={cx("nf-nav-item", active && "is-active")} aria-expanded={isOpen} onClick={() => setExpanded((e) => ({ ...e, [it.href]: !isOpen }))}>
                      <NavIcon name={it.icon} /><span className="nf-nav-label">{it.label}</span>
                      <CaretDown size={14} className="nf-nav-caret" style={{ marginLeft: "auto", color: "var(--nf-icon-contrast)", transform: isOpen ? "rotate(180deg)" : undefined, transition: "transform 140ms" }} />
                    </button>
                  ) : it.external ? (
                    <a href={it.href} className="nf-nav-item" target="_blank" rel="noopener noreferrer">
                      <NavIcon name={it.icon} /><span className="nf-nav-label">{it.label}</span>
                    </a>
                  ) : (
                    <Link href={it.href} className={cx("nf-nav-item", active && "is-active")} aria-current={active ? "page" : undefined}>
                      <NavIcon name={it.icon} /><span className="nf-nav-label">{it.label}</span>
                      {count ? <span className="nf-nav-count">{count}</span> : null}
                    </Link>
                  )}
                  {hasChildren && isOpen && (
                    <div className="nf-nav-sub">
                      {it.children!.map((c) => <Link key={c.href} href={c.href} className={cx("nf-nav-subitem", pathname === c.href && "is-active")} aria-current={pathname === c.href ? "page" : undefined}>{c.label}</Link>)}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        ))}
      </nav>
    </aside>
  );
}

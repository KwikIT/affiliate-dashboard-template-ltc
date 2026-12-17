/** Page-level tabs shared by the three commission reports. Server-safe: plain links. */
import Link from "next/link";
import { cx, num } from "@/lib/format";
import styles from "./commissions.module.css";

export type CommissionTab = "summary" | "details" | "volumes";

const TABS: { key: CommissionTab; label: string; href: string }[] = [
  { key: "summary", label: "Summary", href: "/commissions" },
  { key: "details", label: "Commission Details", href: "/commissions/details" },
  { key: "volumes", label: "Volume Totals", href: "/commissions/volumes" },
];

export function CommissionTabs({ active, counts }: { active: CommissionTab; counts?: Partial<Record<CommissionTab, number>> }) {
  return (
    <div className={styles.tabsWrap}>
      <nav className="nf-tabs" aria-label="Commission reports">
        {TABS.map((t) => {
          const n = counts?.[t.key];
          return (
            <Link key={t.key} href={t.href} className={cx("nf-tab", t.key === active && "is-active")} aria-current={t.key === active ? "page" : undefined}>
              {t.label}
              {n != null && <span className={styles.tabCount}>{num(n)}</span>}
            </Link>
          );
        })}
      </nav>
    </div>
  );
}

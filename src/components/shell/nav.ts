import { isHiddenRoute } from "@/lib/features";

/** Navigation — merges the designer's Dashboard sidebar with the back-office page mockups' Organization / Orders / Commissions trees. */
// external: a server redirect that leaves the app (e.g. wallet SSO): opened in a new tab with a plain link.
export interface NavItem { label: string; href: string; icon: string; count?: number; external?: boolean; children?: { label: string; href: string }[] }
export interface NavGroup { label?: string; items: NavItem[] }

export const NAV: NavGroup[] = [
  { items: [
    { label: "Dashboard", href: "/dashboard", icon: "house" },
    { label: "Commissions", href: "/commissions", icon: "money", children: [
      { label: "Commission Summary", href: "/commissions" },
      { label: "Commission Details", href: "/commissions/details" },
      { label: "Volume Totals", href: "/commissions/volumes" },
    ] },
    { label: "Organization", href: "/organization", icon: "users-three", children: [
      { label: "Overview", href: "/organization" },
      { label: "Downline Tree", href: "/organization/tree" },
      { label: "Downline Explorer 3D", href: "/organization/explorer" },
      { label: "Distributor Groups", href: "/organization/distributors" },
      { label: "Customer Groups", href: "/organization/customers" },
      { label: "Groups & Segments", href: "/organization/segments" },
      { label: "Recognition", href: "/organization/recognition" },
    ] },
    { label: "Orders", href: "/orders", icon: "shopping-bag-open", children: [
      { label: "Order Summary", href: "/orders" },
      { label: "Personal Orders", href: "/orders/personal" },
      { label: "Team Orders", href: "/orders/team" },
      { label: "Customer Orders", href: "/orders/customers" },
      { label: "Autoship", href: "/orders/autoship" },
      { label: "Subscriptions (Autoship)", href: "/orders/subscriptions" },
      { label: "Place New Order", href: "/orders/new" },
      { label: "Order on Behalf", href: "/orders/on-behalf" },
    ] },
    { label: "Wallet", href: "/api/wallet/sso", icon: "wallet", external: true },
    { label: "New U Rewards", href: "/rewards", icon: "gift" },
    { label: "Alerts", href: "/alerts", icon: "bell" },
    { label: "Resources", href: "/resources", icon: "book-open" },
  ] },
  { items: [
    { label: "Settings", href: "/settings", icon: "gear" },
    { label: "Help & Support", href: "/support", icon: "lifebuoy" },
  ] },
];

// NAV without the mock-data pages (see src/lib/features.ts); a parent whose children are all hidden goes too.
export const VISIBLE_NAV: NavGroup[] = NAV
  .map((g) => ({ ...g, items: g.items.flatMap((it): NavItem[] => {
    if (!it.children) return isHiddenRoute(it.href) ? [] : [it];
    const children = it.children.filter((c) => !isHiddenRoute(c.href));
    return children.length ? [{ ...it, children }] : [];
  }) }))
  .filter((g) => g.items.length > 0);

export function pageTitleFor(pathname: string): string {
  for (const g of NAV) for (const it of g.items) {
    const child = it.children?.find((c) => c.href === pathname);
    if (child) return child.label;
    if (it.href === pathname) return it.label;
  }
  return "New U Life";
}

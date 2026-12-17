// Pages and widgets that still run on the seeded mock dataset (src/lib/data) are hidden until they have real data.
// Set NEXT_PUBLIC_SHOW_MOCK_FEATURES=1 to show them again (local demos). Read at build time: rebuild after changing it.
// Edge-safe: the middleware imports this.
export const SHOW_MOCK_FEATURES = process.env.NEXT_PUBLIC_SHOW_MOCK_FEATURES === "1";

// Routes backed only by mock data. "/orders" alone is the Order Summary page, not its children.
const MOCK_PREFIXES = [
  "/commissions", "/organization", "/orders/customers", "/orders/subscriptions", "/orders/new",
  "/rewards", "/alerts", "/resources", "/settings", "/support",
];
const MOCK_EXACT = ["/orders"];

export function isHiddenRoute(pathname: string): boolean {
  if (SHOW_MOCK_FEATURES) return false;
  return MOCK_EXACT.includes(pathname) || MOCK_PREFIXES.some((p) => pathname === p || pathname.startsWith(p + "/"));
}

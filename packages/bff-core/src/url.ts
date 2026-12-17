// Credentials must never travel over plain http. Localhost is allowed for tests.
// Also trims trailing slashes so paths can be joined with "/".
export function requireHttps(name: string, value: string): string {
  const url = new URL(value);
  const isLocal = url.hostname === "localhost" || url.hostname === "127.0.0.1";
  if (url.protocol !== "https:" && !isLocal) throw new Error(`${name} must use https`);

  return value.replace(/\/+$/, "");
}

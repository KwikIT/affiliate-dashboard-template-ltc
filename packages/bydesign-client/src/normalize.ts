// Tolerant field readers for ByDesign payloads.
//
// Several standard endpoints publish no response schema ("Sample not available" on the Help page),
// and field casing varies between tenants and API versions. These helpers read a field under any
// of several candidate names, case-insensitively, and coerce it to the expected type or null.
// Carried over from AVA (routes/reports.js), minus its hard-coded currency stripping.

export interface NormalizeOptions {
  // Currency markers to strip from numeric strings before parsing, e.g. ["HK", "$", "¥"].
  // Thousands separators and whitespace are always stripped. Default: none.
  currencySymbols?: string[];
}

export function rec(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
}

// The first non-null value under any of the keys, matched case-insensitively.
export function pick(obj: unknown, ...keys: string[]): unknown {
  const record = rec(obj);
  if (!record) return undefined;
  const actualKeys = new Map(Object.keys(record).map((key) => [key.toLowerCase(), key]));
  for (const key of keys) {
    const actual = actualKeys.get(key.toLowerCase());
    if (actual !== undefined && record[actual] !== undefined && record[actual] !== null) return record[actual];
  }
  return undefined;
}

// The value itself when it's an array, else the first array under any of the keys, else [].
export function pickArray(obj: unknown, ...keys: string[]): unknown[] {
  if (Array.isArray(obj)) return obj;
  const value = pick(obj, ...keys);
  return Array.isArray(value) ? value : [];
}

// The first matching field anywhere in a nested payload (breadth-first).
export function deepPick(obj: unknown, ...keys: string[]): unknown {
  const wanted = new Set(keys.map((key) => key.toLowerCase()));
  const queue: unknown[] = [obj];
  const seen = new Set<unknown>();
  while (queue.length > 0) {
    const current = queue.shift();
    if (!current || typeof current !== "object" || seen.has(current)) continue;
    seen.add(current);
    if (Array.isArray(current)) {
      queue.push(...current);
      continue;
    }
    for (const [key, value] of Object.entries(current)) {
      if (wanted.has(key.toLowerCase()) && value !== null && value !== undefined) return value;
    }
    queue.push(...Object.values(current));
  }
  return undefined;
}

export function createNumberReader({ currencySymbols = [] }: NormalizeOptions = {}) {
  const symbols = currencySymbols.map(escapeRegExp).join("|");
  const strip = new RegExp(symbols ? `${symbols}|[,\\s]` : "[,\\s]", "g");

  return function asNum(value: unknown): number | null {
    if (typeof value === "number" && Number.isFinite(value)) return value;
    if (typeof value === "string" && value.trim()) {
      const n = Number(value.replace(strip, ""));
      if (Number.isFinite(n)) return n;
    }
    return null;
  };
}

export function asStr(value: unknown): string | null {
  if (typeof value === "string" && value.trim()) return value.trim();
  if (typeof value === "number" && Number.isFinite(value)) return String(value);
  return null;
}

export function asBool(value: unknown): boolean {
  if (typeof value === "boolean") return value;
  if (typeof value === "string") return value.toLowerCase() === "true";
  return false;
}

// Integer from a number or numeric string, ignoring currency handling.
export function asInt(value: unknown): number | null {
  const n = typeof value === "string" && value.trim() ? Number(value) : value;
  return typeof n === "number" && Number.isFinite(n) ? Math.trunc(n) : null;
}

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

// Probes ByDesign paths against a sandbox and writes each response's shape (field names, types,
// array sizes) to a file. Values are never written or printed, and neither are credentials.
//
// Use it on a new tenant: to check the standard endpoints, to learn the shape of its own
// (tenant-specific) endpoints before typing them, and to size its downline source.
//
//   npm run bydesign:discover -- --rep 1939099
//   npm run bydesign:discover -- --rep 1939099 --paths my-tenant-paths.txt --out shapes.json
//
// Options:
//   --rep <repDID>          Fills {repDID}. Required when a path uses it.
//   --paths <file>          One GET path per line (default: standard-endpoints.txt next to this script).
//   --out <file>            Where to write the shapes (default: bydesign-discovery.json).
//   --market <code>         Use the BYDESIGN_<CODE>_API_* account instead of the default one.
//   --volume-type <id>      Fills {volumeTypeID} (default 1).
//   --days <n>              {startDate}..{endDate} window ending today (default 90).
//
// Reads BYDESIGN_API_BASE_URL, BYDESIGN_API_USERNAME and BYDESIGN_API_PASSWORD from the
// environment (e.g. `node --env-file=.env.local`, which the npm script does).

import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { BffError } from "@kwikit/bff-core";
import { byDesignConfig, createByDesignClient } from "../src";

// The outcome is printed below; skip the client's own warning lines.
process.env.LOG_LEVEL ??= "error";

// Shape of a JSON value, without the value.
type Shape = string | { array: number; items: Shape } | { [key: string]: Shape };

// Arrays: how many items to merge into the item shape.
const SAMPLE_ITEMS = 200;

const { values: args } = parseArgs({
  options: {
    rep: { type: "string" },
    paths: { type: "string", default: fileURLToPath(new URL("./standard-endpoints.txt", import.meta.url)) },
    out: { type: "string", default: "bydesign-discovery.json" },
    market: { type: "string" },
    "volume-type": { type: "string", default: "1" },
    days: { type: "string", default: "90" },
  },
});

const config = byDesignConfig(args.market);
if (!config) {
  console.error("ByDesign isn't configured: set BYDESIGN_API_BASE_URL, BYDESIGN_API_USERNAME and BYDESIGN_API_PASSWORD.");
  process.exit(1);
}

const end = new Date();
const start = new Date(end.getTime() - Number(args.days) * 24 * 60 * 60 * 1000);
const placeholders: Record<string, string | undefined> = {
  repDID: args.rep,
  startDate: start.toISOString().slice(0, 10),
  endDate: end.toISOString().slice(0, 10),
  volumeTypeID: args["volume-type"],
};

const paths = readFileSync(args.paths, "utf8")
  .split("\n")
  .map((line) => line.trim())
  .filter((line) => line && !line.startsWith("#"));

// No cache and no retries: we want to see each endpoint's first answer.
const client = createByDesignClient(config, { cacheTtlMs: 0, retries: 0 });
const results = [];

for (const template of paths) {
  const path = fill(template);
  const startedAt = Date.now();
  try {
    const body = await client.get(path);
    const ms = Date.now() - startedAt;
    results.push({ path: template, status: "ok", ms, shape: shapeOf(body) });
    console.log(`ok     ${String(ms).padStart(5)}ms  ${template}  ${summary(body)}`);
  } catch (err) {
    const ms = Date.now() - startedAt;
    const code = err instanceof BffError ? err.code : "INTERNAL";
    // detail is ByDesign's message (e.g. "The Rep DID entered cannot be found."), never a credential.
    const detail = err instanceof BffError ? err.detail : err instanceof Error ? err.message : undefined;
    results.push({ path: template, status: "error", ms, code, detail });
    console.log(`error  ${String(ms).padStart(5)}ms  ${template}  ${code}${detail ? ` (${detail})` : ""}`);
  }
}

writeFileSync(args.out, JSON.stringify({
  probedAt: new Date().toISOString(),
  host: new URL(config.baseUrl).host,
  tenantPath: new URL(config.baseUrl).pathname,
  market: config.market,
  rep: args.rep ?? null,
  results,
}, null, 2) + "\n");
console.log(`\nWrote ${results.length} shapes to ${args.out}`);

function fill(template: string): string {
  return template.replace(/\{(\w+)\}/g, (_match, name: string) => {
    const value = placeholders[name];
    if (!value) {
      console.error(`${template}: no value for {${name}}. Pass it as an option (e.g. --rep).`);
      process.exit(1);
    }
    return encodeURIComponent(value);
  });
}

function shapeOf(value: unknown): Shape {
  if (value === null) return "null";
  if (Array.isArray(value)) {
    const items = value.slice(0, SAMPLE_ITEMS).map(shapeOf);
    return { array: value.length, items: items.length ? items.reduce(merge) : "unknown" };
  }
  if (typeof value === "object") {
    return Object.fromEntries(Object.entries(value as Record<string, unknown>).map(([key, v]) => [key, shapeOf(v)]));
  }
  return typeof value;
}

// Merges two shapes: union of object keys, "a | b" where types differ.
function merge(a: Shape, b: Shape): Shape {
  if (typeof a === "string" && typeof b === "string") {
    return a === b ? a : [...new Set([...a.split(" | "), ...b.split(" | ")])].sort().join(" | ");
  }
  if (isArrayShape(a) && isArrayShape(b)) return { array: Math.max(a.array, b.array), items: merge(a.items, b.items) };
  if (isObjectShape(a) && isObjectShape(b)) {
    const merged: { [key: string]: Shape } = { ...a };
    for (const [key, shape] of Object.entries(b)) merged[key] = key in merged ? merge(merged[key], shape) : shape;
    return merged;
  }
  return "mixed";
}

function isArrayShape(shape: Shape): shape is { array: number; items: Shape } {
  return typeof shape === "object" && "array" in shape && "items" in shape;
}

function isObjectShape(shape: Shape): shape is { [key: string]: Shape } {
  return typeof shape === "object" && !isArrayShape(shape);
}

function summary(body: unknown): string {
  if (Array.isArray(body)) return `(array, ${body.length} items)`;
  if (body && typeof body === "object") {
    const keys = Object.keys(body);
    return `(object: ${keys.slice(0, 6).join(", ")}${keys.length > 6 ? ", …" : ""})`;
  }
  return `(${body === null ? "null" : typeof body})`;
}

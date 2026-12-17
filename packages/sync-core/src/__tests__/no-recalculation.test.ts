// "The sync copies ByDesign's numbers": no code path in this package computes a volume, commission or rank.
// A coarse static check over the package source (tests excluded), backed by the value-for-value tests in
// jobs.test.ts. If this fails, don't widen the allowlist: move the computation out, or ask ByDesign for it.

import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const SRC = join(import.meta.dirname, "..");

function sources(dir: string): { path: string; text: string }[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return name === "__tests__" ? [] : sources(path);
    return path.endsWith(".ts") ? [{ path, text: readFileSync(path, "utf8").replace(/\/\/.*$/gm, "") }] : [];
  });
}

const COMP = "(value|amount|volume|totalEarned|earned|qv|cv|pv|rank|percentage|commission)\\w*";
const FORBIDDEN: [string, RegExp][] = [
  ["reduce() (summing rows)", /\.reduce\s*\(/],
  ["SQL aggregate", /\b(sum|avg)\s*\(/i],
  ["arithmetic on a comp value", new RegExp(`\\b${COMP}\\b\\s*[-+*/%]\\s*[\\w(]|[\\w)]\\s*[-+*/%]\\s*\\b${COMP}\\b(?!\\s*[:(])`, "i")],
  ["compound assignment to a comp value", new RegExp(`\\b${COMP}\\b\\s*[-+*/]=`, "i")],
  ["rounding", /Math\.(round|floor|ceil|trunc)\s*\(|toFixed\s*\(/],
];

describe("no recalculation of comp values", () => {
  const files = sources(SRC);

  it("scans the package source", () => {
    expect(files.length).toBeGreaterThan(5);
  });

  it.each(FORBIDDEN)("no %s", (_label, pattern) => {
    // pickSample's index pick is the one rounding in the package, and it isn't a comp value.
    const hits = files.flatMap(({ path, text }) => text.split("\n")
      .filter((line) => pattern.test(line) && !line.includes("Math.floor(random()"))
      .map((line) => `${path.slice(SRC.length)}: ${line.trim()}`));
    expect(hits).toEqual([]);
  });
});

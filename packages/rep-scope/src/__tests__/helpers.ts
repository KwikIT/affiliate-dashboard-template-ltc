import { createGenealogy, type DownlineSourceRow } from "@kwikit/bydesign-client/genealogy";
import { scopeConfig, type ScopeConfig } from "../config";
import { scopeFor } from "../scope";

// A's downline: B1 and B2 recruited directly, B3 under B1. C has its own, separate downline.
// ADMIN is an admin with no downline.
export const TREE: Record<string, DownlineSourceRow[]> = {
  A: [
    { RepDID: "A", RepName: "Rep, A" },
    { RepDID: "B1", RepName: "One, B", ParentRepDID: "A" },
    { RepDID: "B2", RepName: "Two, B", ParentRepDID: "A" },
    { RepDID: "B3", RepName: "Three, B", ParentRepDID: "B1" },
  ],
  C: [{ RepDID: "C1", RepName: "One, C", ParentRepDID: "C" }],
};

export function config(env: Record<string, string | undefined> = {}, options = {}): ScopeConfig {
  return scopeConfig({ REP_SCOPE_ADMIN_REP_DIDS: "ADMIN", ...env }, options);
}

// Genealogy over TREE, counting every source call (one per ByDesign request).
export function testGenealogy(tree: Record<string, DownlineSourceRow[]> = TREE) {
  const calls: string[] = [];
  const genealogy = createGenealogy({
    source: async (repDid) => {
      calls.push(repDid);
      return tree[repDid] ?? [];
    },
  });
  return { genealogy, calls };
}

// The same tree from a source without ParentRepDID (some tenant endpoints don't send it).
export function flatGenealogy() {
  return testGenealogy(Object.fromEntries(Object.entries(TREE).map(([rep, rows]) => [rep, rows.map(({ RepDID, RepName }) => ({ RepDID, RepName }))])));
}

export function failingGenealogy() {
  return createGenealogy({
    source: async () => {
      throw new Error("ByDesign down");
    },
  });
}

export function scopeOf(repDid: string, env: Record<string, string | undefined> = {}, genealogy = testGenealogy().genealogy) {
  return scopeFor(repDid, { genealogy, config: config(env) });
}

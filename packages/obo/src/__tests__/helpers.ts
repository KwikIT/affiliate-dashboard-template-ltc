import { createGenealogy, type DownlineSourceRow } from "@kwikit/bydesign-client/genealogy";
import { scopeConfig, scopeFor, type RepScope } from "@kwikit/rep-scope";

// PAYER's downline: R1 and R2 recruited directly, R3 under R1. OTHER has its own, separate downline.
export const TREE: Record<string, DownlineSourceRow[]> = {
  PAYER: [
    { RepDID: "PAYER", RepName: "Payer, Pat" },
    { RepDID: "R1", RepName: "One, Rep", ParentRepDID: "PAYER" },
    { RepDID: "R2", RepName: "Li, Wei", ParentRepDID: "PAYER" },
    { RepDID: "R3", RepName: "Three, Rep", ParentRepDID: "R1" },
  ],
  OTHER: [{ RepDID: "X1", RepName: "Else, Someone", ParentRepDID: "OTHER" }],
};

export function testDownline(tree: Record<string, DownlineSourceRow[]> = TREE) {
  const calls: string[] = [];
  const genealogy = createGenealogy({
    source: async (repDid) => {
      calls.push(repDid);
      return tree[repDid] ?? [];
    },
  });
  return { genealogy, calls };
}

// The same tree from a source that doesn't send ParentRepDID (like NEWU's DownlineLookup).
export function flatDownline() {
  const flat = Object.fromEntries(Object.entries(TREE).map(([rep, rows]) => [rep, rows.map(({ RepDID, RepName }) => ({ RepDID, RepName }))]));
  return testDownline(flat).genealogy;
}

export function failingDownline() {
  return createGenealogy({
    source: async () => {
      throw new Error("ByDesign down");
    },
  });
}

// A rep-scope scope for the listing predicates (they only read scope.self).
export function scope(repDid: string): RepScope {
  return scopeFor(repDid, { genealogy: testDownline().genealogy, config: scopeConfig({}) });
}

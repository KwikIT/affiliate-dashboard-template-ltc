import { createGenealogy, type DownlineSourceRow } from "@kwikit/bydesign-client/genealogy";
import { scopeConfig, scopeFor, scopeFromSession, type RepScope } from "@kwikit/rep-scope";
import type { EboCustomer } from "../customer";

// REP's downline: S1 and S2 recruited directly, S3 under S1. OTHER has its own, separate downline.
// ADMIN is an admin with no downline.
export const TREE: Record<string, DownlineSourceRow[]> = {
  REP: [
    { RepDID: "REP", RepName: "Rep, Acting" },
    { RepDID: "S1", RepName: "One, Sponsor", ParentRepDID: "REP" },
    { RepDID: "S2", RepName: "Li, Wei", ParentRepDID: "REP" },
    { RepDID: "S3", RepName: "Three, Sponsor", ParentRepDID: "S1" },
  ],
  OTHER: [{ RepDID: "X1", RepName: "Else, Someone", ParentRepDID: "OTHER" }],
};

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

// The same tree from a source without ParentRepDID (some tenants' downline endpoints send none).
export function flatGenealogy() {
  return testGenealogy(Object.fromEntries(Object.entries(TREE).map(([rep, rows]) => [rep, rows.map(({ RepDID, RepName }) => ({ RepDID, RepName }))]))).genealogy;
}

export function failingGenealogy() {
  return createGenealogy({
    source: async () => {
      throw new Error("ByDesign down");
    },
  });
}

export function scopeOf(repDid: string, env: Record<string, string | undefined> = {}, genealogy = testGenealogy().genealogy): RepScope {
  return scopeFor(repDid, { genealogy, config: scopeConfig({ REP_SCOPE_ADMIN_REP_DIDS: "ADMIN", ...env }) });
}

export function scopeFromTestSession(session: { repDid: string }, genealogy = testGenealogy().genealogy): RepScope {
  return scopeFromSession(session, { genealogy, config: scopeConfig({}) });
}

// AVA's EBO fixture shape: a mainland customer with a district.
export const CN_CUSTOMER: EboCustomer = {
  firstName: "丽",
  lastName: "李",
  email: "li+new@example.com",
  phone: "138 0013 8000",
  address: {
    district: "天河区",
    address1: "天河路2号",
    address2: "3栋 401",
    city: "广州市",
    province: "广东省",
    zip: "510000",
    country: "CN",
  },
};

export const US_CUSTOMER: EboCustomer = {
  firstName: "Ann Marie",
  lastName: "O'Neil",
  email: "ann+test@example.com",
  phone: "+1 (801) 555-0100",
  address: { address1: "1 Main St", city: "Salt Lake City", province: "UT", zip: "84101", country: "US" },
};

export async function captureLogs<T>(run: () => Promise<T>): Promise<{ result: T; lines: Record<string, unknown>[] }> {
  const { vi } = await import("vitest");
  // Tests run with LOG_LEVEL=error; lower it so bff-core's log writes warn/info lines.
  vi.stubEnv("LOG_LEVEL", "info");
  const write = vi.spyOn(console, "log").mockImplementation(() => {});
  try {
    const result = await run();
    return { result, lines: write.mock.calls.map((call) => JSON.parse(String(call[0]))) };
  } finally {
    write.mockRestore();
    vi.unstubAllEnvs();
  }
}

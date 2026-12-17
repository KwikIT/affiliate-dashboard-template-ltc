// "Log in as A, request B" for every rep-keyed endpoint (packages/rep-scope/SKILL.md). Each route runs through
// the app's real wiring (requestScope, rep-scope config, the OBO/EBO packages) with the session, the ByDesign
// downline, Shopify and the wallet swapped for test doubles.
//
//   A (1001): downline B (1002, direct) and B2 (1003, under B)
//   C (2001): downline C1 (2002), outside A's tree
//   MH-77:    the old dashboard's placeholder ID, never a real rep
//
// Add a block here for every new endpoint that reads or acts on rep data.

import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const state = vi.hoisted(() => ({
  session: null as null | { repDid: string; email: string | null; firstName: string | null; lastName: string | null },
  ordersFor: [] as string[],
  walletFor: [] as string[],
  statuses: {} as Record<string, string>,
}));

vi.mock("@/lib/auth", () => ({ getSession: async () => state.session }));

vi.mock("@/server/bff/obo", async () => {
  const { createGenealogy } = await import("@kwikit/bydesign-client/genealogy");
  const { oboConfig } = await import("@kwikit/obo");
  const tree: Record<string, { RepDID: string; RepName: string; ParentRepDID: string }[]> = {
    "1001": [
      { RepDID: "1002", RepName: "Bee, Rep", ParentRepDID: "1001" },
      { RepDID: "1003", RepName: "Deep, Rep", ParentRepDID: "1002" },
    ],
    "2001": [{ RepDID: "2002", RepName: "Sea, Rep", ParentRepDID: "2001" }],
  };
  const genealogy = createGenealogy({ source: async (repDid) => tree[repDid] ?? [] });
  return {
    oboGenealogy: () => genealogy,
    newuOboConfig: () => oboConfig({ OBO_STORE_URL: "https://shop-{market}.example.com/", OBO_TREE_RULE: process.env.OBO_TREE_RULE }),
    newuOboDownline: () => ({
      findDownlineMember: async (repDid: string, target: string | null | undefined) => {
        const member = await genealogy.findDownlineMember(repDid, target);
        return member && { ...member, status: state.statuses[member.repDid] ?? "Active", market: "US" };
      },
    }),
    newuMemberMarket: (member: { market?: string | null }) => member.market ?? null,
  };
});

// BD01 statuses (state.statuses): everyone is Active unless a test says otherwise.
vi.mock("@/server/bff/bydesign/client", () => ({ byDesignClient: () => ({}) }));
vi.mock("@/server/bff/bydesign/repFacts", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/server/bff/bydesign/repFacts")>()),
  repFacts: async (_bd: unknown, repDid: string) => ({ status: state.statuses[repDid] ?? "Active", sponsorRepDid: null, market: "US" }),
}));

vi.mock("@/server/bff/wallet", () => ({
  netFiWallet: () => null,
  walletService: () => ({
    status: () => ({}),
    sso: async ({ repDid }: { repDid: string }) => {
      state.walletFor.push(repDid);
      return { outcome: "redirect", url: "https://wallet.example.com/sso/once" };
    },
  }),
}));

vi.mock("@/server/bff/loaders/personalOrders", () => ({
  loadPersonalOrders: async ({ repId }: { repId: string }) => {
    state.ordersFor.push(repId);
    return { orders: [], source: "test" };
  },
}));

const A = "1001";
const B = "1002";
const B2 = "1003";
const C = "2001";
const C1 = "2002";
const PLACEHOLDER = "MH-77";

const signIn = (repDid: string | null) => {
  state.session = repDid === null ? null : { repDid, email: `${repDid}@example.com`, firstName: "Rep", lastName: repDid };
};

let routes: {
  search: typeof import("@/app/api/obo/search/route").GET;
  recipients: typeof import("@/app/api/obo/recipients/[repDid]/route").GET;
  enroll: typeof import("@/app/api/obo/enroll-link/route").POST;
  orders: typeof import("@/app/api/orders/personal/route").GET;
  wallet: typeof import("@/app/api/wallet/sso/route").GET;
};

beforeAll(async () => {
  routes = {
    search: (await import("@/app/api/obo/search/route")).GET,
    recipients: (await import("@/app/api/obo/recipients/[repDid]/route")).GET,
    enroll: (await import("@/app/api/obo/enroll-link/route")).POST,
    orders: (await import("@/app/api/orders/personal/route")).GET,
    wallet: (await import("@/app/api/wallet/sso/route")).GET,
  };
});

beforeEach(() => {
  signIn(A);
  state.ordersFor = [];
  state.walletFor = [];
  state.statuses = {};
  vi.stubEnv("REP_SCOPE_TREE_RULE", "");
  vi.stubEnv("ENROLLMENT_BASE_URL", "https://shop.example.com/pages/enroll");
});

afterEach(() => vi.unstubAllEnvs());

const search = (q = "") => routes.search(new NextRequest(`http://localhost/api/obo/search?q=${encodeURIComponent(q)}`));
const recipients = (target: string) =>
  routes.recipients(new Request(`http://localhost/api/obo/recipients/${target}`), { params: Promise.resolve({ repDid: target }) });
const enroll = (sponsorRepDid: string) =>
  routes.enroll(
    new Request("http://localhost/api/obo/enroll-link", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        sponsorRepDid,
        customer: {
          firstName: "丽",
          lastName: "李",
          email: "li+new@example.com",
          phone: "13800138000",
          address: { district: "天河区", address1: "天河路2号", city: "广州市", province: "广东省", zip: "510000", country: "CN" },
        },
      }),
    }),
  );
const orders = () => routes.orders();
const wallet = () => routes.wallet(new NextRequest("http://localhost/api/wallet/sso"));

describe("GET /api/obo/search (downline picker)", () => {
  it("A sees A's downline only", async () => {
    const res = await search();
    expect(res.status).toBe(200);
    expect((await res.json()).map((m: { repDid: string }) => m.repDid).sort()).toEqual([B, B2]);
  });

  it("A searching for C's people finds nothing", async () => {
    expect(await (await search(C1)).json()).toEqual([]);
    expect(await (await search("Sea")).json()).toEqual([]);
  });

  it("C sees C's downline, not A's", async () => {
    signIn(C);
    expect((await (await search()).json()).map((m: { repDid: string }) => m.repDid)).toEqual([C1]);
  });

  it.each([[PLACEHOLDER, 403], [null, 403]])("session %s gets %s", async (rep, status) => {
    signIn(rep);
    expect((await search()).status).toBe(status);
  });
});

describe("GET /api/obo/recipients/:repDid (order on behalf)", () => {
  it.each([
    ["B, a direct recruit", B, 200],
    ["B2, deeper in A's tree", B2, 200],
    ["C, another rep", C, 403],
    ["C1, in C's downline", C1, 403],
    ["A themself", A, 403],
    ["an unknown rep", "9999", 403],
  ])("A → %s: %s", async (_label, target, status) => {
    expect((await recipients(target)).status).toBe(status);
  });

  it("a placeholder session gets 403 even for a real downline member", async () => {
    signIn(PLACEHOLDER);
    expect((await recipients(B)).status).toBe(403);
  });

  it("OBO_TREE_RULE=direct: personally sponsored only", async () => {
    vi.stubEnv("OBO_TREE_RULE", "direct");
    expect((await recipients(B)).status).toBe(200);
    expect((await recipients(B2)).status).toBe(403);
  });

  it.each(["Call Customer Service", "Pre-cancellation", "Suspended"])("a recipient with status %s gets 403", async (status) => {
    state.statuses[B] = status;
    expect((await recipients(B)).status).toBe(403);
  });

  it("links to the recipient's market's store", async () => {
    const body = await (await recipients(B)).json();
    expect(new URL(body.options[0].url).host).toBe("shop-us.example.com");
  });
});

describe("POST /api/obo/enroll-link (enroll on behalf)", () => {
  it.each([
    ["C, another rep", C, 403],
    ["C1, in C's downline", C1, 403],
  ])("A → sponsor %s: %s", async (_label, sponsor, status) => {
    expect((await enroll(sponsor)).status).toBe(status);
  });

  it("A → sponsor B is allowed", async () => {
    expect((await enroll(B)).status).toBe(200);
  });

  it.each([[B, "Suspended"], [A, "Pre-cancellation"]])("A → sponsor %s with status %s gets 403", async (sponsor, status) => {
    state.statuses[sponsor] = status;
    expect((await enroll(sponsor)).status).toBe(403);
  });

  it("a placeholder session gets 403", async () => {
    signIn(PLACEHOLDER);
    expect((await enroll(B)).status).toBe(403);
  });
});

describe("GET /api/orders/personal (own only)", () => {
  it("loads A's orders and nobody else's", async () => {
    expect((await orders()).status).toBe(200);
    expect(state.ordersFor).toEqual([A]);
  });

  it("C gets C's orders", async () => {
    signIn(C);
    await orders();
    expect(state.ordersFor).toEqual([C]);
  });

  it("a placeholder session gets 403 and loads nothing", async () => {
    signIn(PLACEHOLDER);
    expect((await orders()).status).toBe(403);
    expect(state.ordersFor).toEqual([]);
  });
});

describe("GET /api/wallet/sso (own only)", () => {
  it("opens A's wallet and nobody else's", async () => {
    expect((await wallet()).status).toBe(302);
    expect(state.walletFor).toEqual([A]);
  });

  it("a placeholder session gets 403 and opens nothing", async () => {
    signIn(PLACEHOLDER);
    expect((await wallet()).status).toBe(403);
    expect(state.walletFor).toEqual([]);
  });

  it("no session is sent to login", async () => {
    signIn(null);
    const res = await wallet();
    expect(res.status).toBe(307);
    expect(res.headers.get("location")).toContain("/login");
    expect(state.walletFor).toEqual([]);
  });
});

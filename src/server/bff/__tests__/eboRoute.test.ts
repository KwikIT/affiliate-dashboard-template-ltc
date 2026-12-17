// POST /api/obo/enroll-link through the app's wiring (env config, rep-scope, CN formatter), with the session,
// the ByDesign downline and NetFi swapped for test doubles.
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { BffError } from "@kwikit/bff-core";
import { createGenealogy } from "@kwikit/bydesign-client/genealogy";

const state = vi.hoisted(() => ({
  session: null as null | { repDid: string },
  downlineDown: false,
  statuses: {} as Record<string, string>,
  emailTaken: false,
}));

vi.mock("@/server/bff/bydesign/client", () => ({ byDesignClient: () => ({}) }));
vi.mock("@/server/bff/bydesign/repFacts", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/server/bff/bydesign/repFacts")>()),
  repFacts: async (_bd: unknown, repDid: string) => ({ status: state.statuses[repDid] ?? "Active", sponsorRepDid: null, market: "CN" }),
}));
vi.mock("@/server/bff/ebo", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/server/bff/ebo")>()),
  newuEmailHasAccount: async () => state.emailTaken,
}));

vi.mock("@/lib/auth", () => ({ getSession: async () => state.session }));
vi.mock("@/server/bff/wallet", () => ({
  netFiWallet: () => ({ walletUuidForRep: async (repDid: string) => (repDid === "1939090" ? "wallet-1939090" : null) }),
}));
vi.mock("@/server/bff/obo", () => ({
  oboGenealogy: () =>
    createGenealogy({
      source: async (repDid) => {
        if (state.downlineDown) throw new BffError("UPSTREAM_ERROR", { upstream: "bydesign" });
        return repDid === "1939090"
          ? [
              { RepDID: "1939099", RepName: "Li, Wei" },
              { RepDID: "1939100", RepName: "Deep, Rep" },
            ]
          : [];
      },
    }),
}));

let POST: (req: Request) => Promise<Response>;

beforeAll(async () => {
  ({ POST } = await import("@/app/api/obo/enroll-link/route"));
});

beforeEach(() => {
  state.session = { repDid: "1939090" };
  state.downlineDown = false;
  state.statuses = {};
  state.emailTaken = false;
  vi.stubEnv("ENROLLMENT_BASE_URL", "https://shop.example.com/pages/enroll");
  vi.stubEnv("REP_SCOPE_TREE_RULE", "");
});

afterEach(() => vi.unstubAllEnvs());

const CUSTOMER = {
  firstName: "丽",
  lastName: "李",
  email: "li+new@example.com",
  phone: "13800138000",
  address: { district: "天河区", address1: "天河路2号", city: "广州市", province: "广东省", zip: "510000", country: "CN" },
};

function post(body: unknown) {
  return POST(new Request("http://localhost/api/obo/enroll-link", { method: "POST", headers: { "Content-Type": "application/json" }, body: typeof body === "string" ? body : JSON.stringify(body) }));
}

describe("POST /api/obo/enroll-link", () => {
  it("answers the store enrollment link for a sponsor in the downline", async () => {
    const res = await post({ sponsorRepDid: "1939099", customer: CUSTOMER });
    expect(res.status).toBe(200);
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    const body = await res.json();
    expect(body.sponsorRepDid).toBe("1939099");
    const params = Object.fromEntries(new URL(body.url).searchParams);
    expect(body.url.startsWith("https://shop.example.com/pages/enroll?")).toBe(true);
    expect(params).toMatchObject({
      obo_rep_id: "1939090",
      obo_wallet_id: "wallet-1939090",
      obo_selected_rep_id: "1939099",
      link_type: "2",
      obo_type: "ebo",
      sponsor_id: "1939099",
      customer_email: "li+new@example.com",
      enrollment_address1: "天河路2号",
      enrollment_district: "天河区",
      enrollment_province: "GD",
      enrollment_country: "CN",
      enrollment_phone: "+8613800138000",
    });
  });

  it("lets the acting rep sponsor the customer themself", async () => {
    const res = await post({ sponsorRepDid: "1939090", customer: CUSTOMER });
    expect(res.status).toBe(200);
  });

  it("answers 403 for a sponsor outside the downline, and logs the refusal", async () => {
    vi.stubEnv("LOG_LEVEL", "warn");
    const write = vi.spyOn(console, "log").mockImplementation(() => {});
    const res = await post({ sponsorRepDid: "7777777", customer: CUSTOMER });
    const lines = write.mock.calls.map((call) => JSON.parse(String(call[0])));
    write.mockRestore();
    expect(res.status).toBe(403);
    expect((await res.json()).error.code).toBe("FORBIDDEN");
    expect(lines).toContainEqual(expect.objectContaining({ event: "ebo.refused", reason: "not_in_downline", repDid: "1939090", sponsorRepDid: "7777777" }));
    expect(JSON.stringify(lines)).not.toContain("example.com");
  });

  it("answers 403 for a blank sponsor and without a session", async () => {
    expect((await post({ sponsorRepDid: " ", customer: CUSTOMER })).status).toBe(403);
    state.session = null;
    expect((await post({ sponsorRepDid: "1939099", customer: CUSTOMER })).status).toBe(403);
  });

  it("answers 403 for a placeholder session RepDID", async () => {
    state.session = { repDid: "pending" };
    expect((await post({ sponsorRepDid: "1939099", customer: CUSTOMER })).status).toBe(403);
  });

  it("answers 503 not configured while ENROLLMENT_BASE_URL is unset", async () => {
    vi.stubEnv("ENROLLMENT_BASE_URL", "");
    const res = await post({ sponsorRepDid: "1939099", customer: CUSTOMER });
    expect(res.status).toBe(503);
    expect((await res.json()).error.code).toBe("NOT_CONFIGURED");
  });

  it("answers 503 for a malformed ENROLLMENT_BASE_URL instead of a broken link", async () => {
    vi.stubEnv("ENROLLMENT_BASE_URL", "shop.example.com/enroll");
    expect((await post({ sponsorRepDid: "1939099", customer: CUSTOMER })).status).toBe(503);
  });

  it("answers 400 with the fields for form errors, and for a body that isn't JSON", async () => {
    const res = await post({ sponsorRepDid: "1939099", customer: { ...CUSTOMER, email: "nope", address: { ...CUSTOMER.address, province: "Narnia" } } });
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.error.code).toBe("BAD_REQUEST");
    expect(body.fields).toEqual({ email: "invalid" });
    const market = await post({ sponsorRepDid: "1939099", customer: { ...CUSTOMER, address: { ...CUSTOMER.address, province: "Narnia" } } });
    expect((await market.json()).fields).toEqual({ "address.province": "invalid" });
    expect((await post("{not json")).status).toBe(400);
  });

  it("answers 502 when ByDesign is down, never allowed", async () => {
    state.downlineDown = true;
    const res = await post({ sponsorRepDid: "1939099", customer: CUSTOMER });
    expect(res.status).toBe(502);
  });

  it("sends NEWU's enrollment app only the market and the sponsor", async () => {
    vi.stubEnv("ENROLLMENT_BASE_URL", "https://enroll.newulife.com/");
    vi.stubEnv("ENROLLMENT_LINK_STYLE", "enroll-app");
    const body = await (await post({ sponsorRepDid: "1939099", customer: CUSTOMER })).json();
    expect(body.url).toBe("https://enroll.newulife.com/?market=CN&repId=1939099");
  });

  it("uses a market's own store page once its enrollment moves to Shopify", async () => {
    vi.stubEnv("ENROLLMENT_BASE_URL", "https://enroll.newulife.com/");
    vi.stubEnv("ENROLLMENT_LINK_STYLE", "enroll-app");
    vi.stubEnv("ENROLLMENT_BASE_URL_CN", "https://shop-cn.example.com/pages/enroll");
    const body = await (await post({ sponsorRepDid: "1939099", customer: CUSTOMER })).json();
    expect(new URL(body.url).host).toBe("shop-cn.example.com");
    expect(new URL(body.url).searchParams.get("sponsor_id")).toBe("1939099");
  });

  it("answers 409 EMAIL_HAS_ACCOUNT (log in instead) for an email that already has an account", async () => {
    state.emailTaken = true;
    const res = await post({ sponsorRepDid: "1939099", customer: CUSTOMER });
    expect(res.status).toBe(409);
    expect((await res.json()).error.code).toBe("EMAIL_HAS_ACCOUNT");
  });

  it.each(["Call Customer Service", "Pre-cancellation", "Suspended"])("answers 403 for a sponsor with status %s", async (status) => {
    state.statuses["1939099"] = status;
    expect((await post({ sponsorRepDid: "1939099", customer: CUSTOMER })).status).toBe(403);
  });

  it("follows REP_SCOPE_TREE_RULE=direct (no parents from the source: only the rep themself)", async () => {
    vi.stubEnv("REP_SCOPE_TREE_RULE", "direct");
    expect((await post({ sponsorRepDid: "1939099", customer: CUSTOMER })).status).toBe(403);
    expect((await post({ sponsorRepDid: "1939090", customer: CUSTOMER })).status).toBe(200);
  });
});

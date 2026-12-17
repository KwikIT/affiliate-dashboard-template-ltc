import { describe, expect, it } from "vitest";
import { resolveIdentity, resolveName } from "../claims";

const names = { repDidClaim: "external_id" };

const SAMPLE = {
  sub: "a84bd187-bb3f-4e90-a27d-0f7948c7d487",
  external_id: "D100",
  email: "rep@example.com",
  given_name: "Alex",
  family_name: "Morgan",
};

describe("resolveIdentity", () => {
  it("maps the RepDID, email and name from their claims", () => {
    expect(resolveIdentity(SAMPLE, names)).toEqual({ repDid: "D100", email: "rep@example.com", firstName: "Alex", lastName: "Morgan" });
  });

  it("never falls back to sub for the RepDID", () => {
    const { external_id: _drop, ...rest } = SAMPLE;
    expect(resolveIdentity(rest, names).repDid).toBeNull();
    expect(resolveIdentity({ sub: "only-sub" }, names).repDid).toBeNull();
  });

  it("treats the RepDID as opaque: no prefix stripping, case change or number parsing", () => {
    expect(resolveIdentity({ external_id: "D0100" }, names).repDid).toBe("D0100");
    expect(resolveIdentity({ external_id: "d100" }, names).repDid).toBe("d100");
    expect(resolveIdentity({ external_id: "0012" }, names).repDid).toBe("0012");
    expect(resolveIdentity({ external_id: "  D100  " }, names).repDid).toBe("D100");
    expect(resolveIdentity({ external_id: 1939099 }, names).repDid).toBe("1939099");
  });

  it("ignores empty and non-string RepDID values", () => {
    expect(resolveIdentity({ external_id: "  " }, names).repDid).toBeNull();
    expect(resolveIdentity({ external_id: { id: "D1" } }, names).repDid).toBeNull();
    expect(resolveIdentity({ external_id: true }, names).repDid).toBeNull();
  });

  it("honors a claim-name override", () => {
    expect(resolveIdentity({ ...SAMPLE, rep_number: "R9" }, { repDidClaim: "rep_number" }).repDid).toBe("R9");
  });
});

describe("resolveName", () => {
  it("splits name when given_name / family_name are absent", () => {
    expect(resolveName({ name: "Mary Ann Smith" })).toEqual({ firstName: "Mary", lastName: "Ann Smith" });
    expect(resolveName({ name: "Cher" })).toEqual({ firstName: "Cher", lastName: null });
    expect(resolveName({})).toEqual({ firstName: null, lastName: null });
  });
});

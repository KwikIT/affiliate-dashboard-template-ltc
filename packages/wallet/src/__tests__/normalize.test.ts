import { describe, expect, it } from "vitest";
import { extractRepDid, extractSsoUrl, redactSsoUrl } from "..";

const LINK = "https://portal.example.com/#/ssologin/tok123&refreshToken=ref456";

describe("extractSsoUrl", () => {
  it("takes a plain string, an object, nested data and double-encoded JSON", () => {
    expect(extractSsoUrl(LINK)).toBe(LINK);
    expect(extractSsoUrl({ url: LINK })).toBe(LINK);
    expect(extractSsoUrl({ sso_url: LINK })).toBe(LINK);
    expect(extractSsoUrl({ data: { ssoUrl: LINK } })).toBe(LINK);
    expect(extractSsoUrl(JSON.stringify({ url: LINK }))).toBe(LINK);
    expect(extractSsoUrl(JSON.stringify(JSON.stringify({ url: LINK })))).toBe(LINK);
    expect(extractSsoUrl(JSON.stringify(LINK))).toBe(LINK);
    expect(extractSsoUrl({ url: JSON.stringify(LINK) })).toBe(LINK);
  });

  it("returns the link byte for byte: the &refreshToken fragment is not 'fixed'", () => {
    expect(extractSsoUrl(`  ${LINK}  `)).toBe(LINK);
    expect(extractSsoUrl({ url: LINK })).not.toContain("?refreshToken");
  });

  it("refuses non-https, junk, empty and ambiguous answers", () => {
    expect(extractSsoUrl("http://portal.example.com/#/ssologin/x")).toBeNull();
    expect(extractSsoUrl("javascript:alert(1)")).toBeNull();
    expect(extractSsoUrl({ message: "ok" })).toBeNull();
    expect(extractSsoUrl(null)).toBeNull();
    expect(extractSsoUrl("")).toBeNull();
    expect(extractSsoUrl({ url: LINK, link: "https://other.example.com/#/ssologin/y" })).toBeNull();
    expect(extractSsoUrl([LINK, LINK.replace("tok123", "tok999")])).toBeNull();
  });

  it("only accepts allowed origins when given", () => {
    expect(extractSsoUrl(LINK, { allowedOrigins: ["https://portal.example.com"] })).toBe(LINK);
    expect(extractSsoUrl(LINK, { allowedOrigins: ["https://portal.example.com/some/path"] })).toBe(LINK);
    expect(extractSsoUrl(LINK, { allowedOrigins: ["https://evil.example.com"] })).toBeNull();
  });
});

describe("extractRepDid", () => {
  it("tolerates the key spellings and numbers", () => {
    for (const key of ["repDid", "rep_did", "RepDID", "REPDID", "repId", "external_id", "externalId", "distributorId"]) {
      expect(extractRepDid({ [key]: "1939099" })).toBe("1939099");
    }
    expect(extractRepDid({ repDid: 1939099 })).toBe("1939099");
    expect(extractRepDid({ data: [{ rep_did: "R-12" }] })).toBe("R-12");
    expect(extractRepDid(JSON.stringify(JSON.stringify({ RepDID: "77" })))).toBe("77");
    expect(extractRepDid("1939099")).toBe("1939099");
  });

  it("refuses junk, placeholders that don't look like ids, and two different RepDIDs", () => {
    expect(extractRepDid({ repDid: "Guest 123" })).toBeNull();
    expect(extractRepDid({ repDid: "" })).toBeNull();
    expect(extractRepDid({ name: "1939099" })).toBeNull();
    expect(extractRepDid({ repDid: "1", external_id: "2" })).toBeNull();
    expect(extractRepDid({ repDid: "1", external_id: "1" })).toBe("1");
    expect(extractRepDid({ data: [{ repDid: "1" }, { repDid: "2" }] })).toBeNull();
  });
});

describe("redactSsoUrl", () => {
  it("keeps origin, path and fragment route, drops the token", () => {
    expect(redactSsoUrl(LINK)).toBe("https://portal.example.com/#/ssologin/…");
    expect(redactSsoUrl("https://p.example.com/app/#/ssologin/abc")).toBe("https://p.example.com/app/#/ssologin/…");
    expect(redactSsoUrl("https://p.example.com/login?token=abc")).toBe("https://p.example.com/login");
    expect(redactSsoUrl("not a url")).toBe("[unparseable]");
    expect(redactSsoUrl(LINK)).not.toContain("tok123");
  });
});

import { afterEach, describe, expect, it } from "vitest";
import { json, startServer, type TestServer } from "@kwikit/bff-core/testing";
import { createByDesignClient } from "@kwikit/bydesign-client";
import { createNewuGenealogy } from "../bydesign/downline";

let server: TestServer | undefined;
afterEach(async () => { await server?.close(); server = undefined; });

const bd = (url: string) => createByDesignClient({ market: "default", baseUrl: url, username: "u", password: "p" }, { cacheTtlMs: 0, retries: 0 });

describe("NEWU downline source (DownlineLookup)", () => {
  it("asks for the whole downline without a searchString and reads Result", async () => {
    server = await startServer((_req, res) => json(res, 200, {
      IsSuccessful: true, MessageTranslationKey: "", Message: "",
      Result: [{ RepDID: "1939099", RepName: "Rep, Test" }, { RepDID: "1939104", RepName: "Test, Sam" }],
    }));
    const members = await createNewuGenealogy(bd(server.url)).loadDownline("1939099");
    expect(server.requests[0].url).toBe("/api/Personal/Enrollment/DownlineLookup?repDID=1939099");
    expect(members).toEqual([{ repDid: "1939104", firstName: "Sam", lastName: "Test", parentRepDid: null, email: null }]);
  });

  it("fails for an unknown rep instead of returning an empty downline", async () => {
    server = await startServer((_req, res) => json(res, 200, {
      IsSuccessful: false, MessageTranslationKey: "CS_WEBAPI_ENROLLMENT_SPONSORLOOKUP_REPDID_NOTFOUND", Message: "RepDID not found.",
    }));
    await expect(createNewuGenealogy(bd(server.url)).loadDownline("0000000")).rejects.toMatchObject({ code: "UPSTREAM_ERROR" });
  });
});

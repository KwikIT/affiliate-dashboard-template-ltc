import { describe, expect, it, vi } from "vitest";
import { BffError, errorResponse } from "../errors";

describe("errorResponse", () => {
  it("renders a BffError as the FE error contract", async () => {
    const res = errorResponse(new BffError("NOT_FOUND", { upstream: "bydesign", detail: "The Rep DID entered cannot be found." }));
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ error: { code: "NOT_FOUND", message: expect.any(String), retryable: false } });
  });

  it("never exposes upstream detail to the FE", async () => {
    const res = errorResponse(new BffError("UPSTREAM_ERROR", { detail: "Trace ID c0d4b36e" }));
    expect(JSON.stringify(await res.json())).not.toContain("c0d4b36e");
  });

  it("hides unknown errors behind INTERNAL", async () => {
    vi.spyOn(console, "log").mockImplementation(() => {});
    const res = errorResponse(new Error("db password is hunter2"));
    expect(res.status).toBe(500);
    const body = await res.json();
    expect(body.error.code).toBe("INTERNAL");
    expect(JSON.stringify(body)).not.toContain("hunter2");
  });
});

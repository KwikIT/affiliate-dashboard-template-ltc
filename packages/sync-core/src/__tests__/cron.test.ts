import { describe, expect, it } from "vitest";
import { authorizeCron } from "../cron";

describe("authorizeCron", () => {
  const secret = "s3cret-s3cret-s3cret";
  it("accepts the scheduler's bearer secret", () => {
    expect(authorizeCron(`Bearer ${secret}`, secret)).toBe(true);
  });
  it("refuses anything else, and everything when the secret is unset or short", () => {
    expect(authorizeCron(`Bearer wrong`, secret)).toBe(false);
    expect(authorizeCron(secret, secret)).toBe(false);
    expect(authorizeCron(null, secret)).toBe(false);
    expect(authorizeCron("Bearer ", "")).toBe(false);
    expect(authorizeCron("Bearer short", "short")).toBe(false);
  });
});

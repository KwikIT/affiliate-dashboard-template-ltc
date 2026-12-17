import { describe, expect, it } from "vitest";
import { netFiConfig } from "../lib/config";

describe("netFiConfig", () => {
  it("returns null until configured", () => {
    expect(netFiConfig({})).toBeNull();
  });
});

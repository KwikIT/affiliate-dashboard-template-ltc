import { describe, expect, it } from "vitest";
import { readIsCommitted } from "../bydesign/committedPeriod";

describe("readIsCommitted", () => {
  it("reads IsCommittedPeriod wherever ByDesign puts it", () => {
    expect(readIsCommitted({ IsCommittedPeriod: true })).toBe(true);
    expect(readIsCommitted({ Result: [{ isCommittedPeriod: "false" }] })).toBe(false);
    expect(readIsCommitted([{ IsCommittedPeriod: 1 }, { IsCommittedPeriod: true }])).toBe(true);
  });

  it("is null (pending) when it's missing or rows disagree", () => {
    expect(readIsCommitted({ Volumes: [] })).toBeNull();
    expect(readIsCommitted([{ IsCommittedPeriod: true }, { IsCommittedPeriod: false }])).toBeNull();
    expect(readIsCommitted(null)).toBeNull();
  });
});

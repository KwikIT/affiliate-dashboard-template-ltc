import { describe, expect, it, vi } from "vitest";
import { DEFAULT_ATTRIBUTE_NAMES as NAMES } from "../config";
import { attributeOboOrder, secretMatches, validateObo, type ValidateDeps } from "../validate";
import { failingDownline, testDownline } from "./helpers";

const WALLETS: Record<string, string> = { "uuid-r2": "R2", "uuid-x1": "X1" };

function deps(overrides: Partial<ValidateDeps> = {}): ValidateDeps {
  return { downline: testDownline().genealogy, resolveRecipientRepDid: async (uuid) => WALLETS[uuid] ?? null, ...overrides };
}

describe("validateObo", () => {
  it("allows OBO when the recipient is in the payer's downline, naming both reps", async () => {
    expect(await validateObo({ type: "obo", payerRepDid: "PAYER", recipientUuid: "uuid-r2" }, deps())).toEqual({
      result: "allowed",
      reason: "recipient is in the payer's downline",
      payerRepDid: "PAYER",
      recipientRepDid: "R2",
    });
  });

  it("rejects OBO when the recipient is outside the downline", async () => {
    expect(await validateObo({ type: "obo", payerRepDid: "PAYER", recipientUuid: "uuid-x1" }, deps())).toMatchObject({ result: "rejected" });
  });

  it("rejects a wallet that isn't linked to a rep", async () => {
    expect(await validateObo({ type: "obo", payerRepDid: "PAYER", recipientUuid: "uuid-unknown" }, deps())).toEqual({
      result: "rejected",
      reason: "recipient wallet is not linked to a rep",
    });
  });

  it.each([
    [{ payerRepDid: "PAYER", recipientUuid: "uuid-r2" }, "type must be obo"],
    [{ type: "obo", recipientUuid: "uuid-r2" }, "payerRepDid is required"],
    [{ type: "obo", payerRepDid: "PAYER" }, "recipientUuid is required"],
  ])("is incomplete without every field (%o)", async (input, reason) => {
    expect(await validateObo(input, deps())).toEqual({ result: "incomplete", reason });
  });

  it("leaves EBO to the ebo package", async () => {
    expect(await validateObo({ type: "EBO", payerRepDid: "PAYER" }, deps())).toMatchObject({ result: "skipped" });
  });

  it("throws instead of guessing when ByDesign or the wallet lookup fails", async () => {
    const input = { type: "obo", payerRepDid: "PAYER", recipientUuid: "uuid-r2" };
    await expect(validateObo(input, deps({ downline: failingDownline() }))).rejects.toThrow();
    await expect(validateObo(input, deps({ resolveRecipientRepDid: vi.fn().mockRejectedValue(new Error("wallet lookup down")) }))).rejects.toThrow();
  });
});

describe("attributeOboOrder (attribution on ingest)", () => {
  it("attributes a stored OBO order to the recipient, with the payer recorded", async () => {
    const order = [
      { name: "__netfi_obo_type", value: "obo" },
      { name: "__netfi_obo_recipient_uuid", value: "uuid-r2" },
      { name: "__obo_payer_rep_did", value: "PAYER" },
      // Edited link params reaching the order change nothing.
      { name: "obo_rep_id", value: "OTHER" },
      { name: "obo_selected_rep_id", value: "X1" },
    ];
    expect(await attributeOboOrder(order, NAMES, deps())).toMatchObject({ result: "allowed", payerRepDid: "PAYER", recipientRepDid: "R2" });
  });

  it("gives no attribution for inconsistent attributes, without calling upstream", async () => {
    const resolveRecipientRepDid = vi.fn();
    const order = [
      { name: "__netfi_obo_type", value: "obo" },
      { name: "__netfi_obo_recipient_uuid", value: "uuid-r2" },
      { name: "__netfi_obo_recipient_uuid", value: "uuid-x1" },
      { name: "__obo_payer_rep_did", value: "PAYER" },
    ];
    expect(await attributeOboOrder(order, NAMES, deps({ resolveRecipientRepDid }))).toEqual({
      result: "incomplete",
      reason: "conflicting values for __netfi_obo_recipient_uuid",
    });
    expect(resolveRecipientRepDid).not.toHaveBeenCalled();
  });

  it("skips ordinary orders", async () => {
    expect(await attributeOboOrder([], NAMES, deps())).toEqual({ result: "skipped", reason: "not an OBO order" });
  });
});

describe("secretMatches", () => {
  it.each([
    ["right", "s3cret", "s3cret", true],
    ["wrong", "nope", "s3cret", false],
    ["different length", "s3cret!", "s3cret", false],
    ["missing", null, "s3cret", false],
    ["unconfigured", "s3cret", null, false],
    ["both empty", "", "", false],
  ])("%s secret → %s", (_label, provided, expected, ok) => {
    expect(secretMatches(provided, expected)).toBe(ok);
  });
});

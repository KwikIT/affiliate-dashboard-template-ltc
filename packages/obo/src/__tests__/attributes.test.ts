import { describe, expect, it } from "vitest";
import { readOboAttributes } from "../attributes";
import { DEFAULT_ATTRIBUTE_NAMES as NAMES } from "../config";

const OBO_ORDER = [
  { name: "__netfi_obo_type", value: "obo" },
  { name: "__netfi_obo_recipient_uuid", value: "uuid-r2" },
  { name: "__netfi_obo_recipient_name", value: "Wei Li" },
  { name: "__obo_payer_rep_did", value: "PAYER" },
  { name: "__obo_started_at", value: "2026-11-02T10:00:00Z" },
];

describe("readOboAttributes", () => {
  it("reads an OBO order", () => {
    expect(readOboAttributes(OBO_ORDER, NAMES)).toEqual({
      kind: "obo",
      attributes: {
        type: "obo",
        payerRepDid: "PAYER",
        recipientUuid: "uuid-r2",
        recipientName: "Wei Li",
        sponsorRepDid: null,
        startedAt: "2026-11-02T10:00:00Z",
      },
    });
  });

  it("is none for an ordinary order", () => {
    expect(readOboAttributes([{ name: "gift_note", value: "hi" }], NAMES)).toEqual({ kind: "none" });
    expect(readOboAttributes(null, NAMES)).toEqual({ kind: "none" });
  });

  it("never reads the payer or recipient from the obo_* link params", () => {
    const tampered = [
      { name: "__netfi_obo_type", value: "obo" },
      { name: "__netfi_obo_recipient_uuid", value: "uuid-r2" },
      { name: "obo_rep_id", value: "ATTACKER" },
      { name: "obo_selected_rep_id", value: "R2" },
    ];
    expect(readOboAttributes(tampered, NAMES)).toEqual({ kind: "invalid", reason: "__obo_payer_rep_did is missing" });
  });

  it("ignores AVA's legacy __obo_type / obo_type keys", () => {
    expect(readOboAttributes([{ name: "__obo_type", value: "obo" }, { name: "obo_type", value: "obo" }], NAMES)).toEqual({ kind: "none" });
  });

  it.each([
    ["the recipient is missing", [{ name: "__netfi_obo_type", value: "obo" }, { name: "__obo_payer_rep_did", value: "PAYER" }]],
    ["the payer is blank", [...OBO_ORDER.filter((a) => a.name !== "__obo_payer_rep_did"), { name: "__obo_payer_rep_did", value: "  " }]],
    ["the type is unknown", [{ name: "__netfi_obo_type", value: "gift" }, { name: "__obo_payer_rep_did", value: "PAYER" }]],
    ["the payer appears twice with different values", [...OBO_ORDER, { name: "__obo_payer_rep_did", value: "OTHER" }]],
    ["an EBO order has no sponsor", [{ name: "__netfi_obo_type", value: "ebo" }, { name: "__obo_payer_rep_did", value: "PAYER" }]],
  ])("is invalid when %s", (_label, attributes) => {
    expect(readOboAttributes(attributes, NAMES).kind).toBe("invalid");
  });

  it("accepts a repeated attribute with the same value", () => {
    expect(readOboAttributes([...OBO_ORDER, { name: "__obo_payer_rep_did", value: "PAYER" }], NAMES).kind).toBe("obo");
  });

  it("uses the brand's attribute names", () => {
    const names = { ...NAMES, type: "_order_type", payerRepDid: "_payer" };
    const order = [
      { name: "_order_type", value: "OBO" },
      { name: "_payer", value: "PAYER" },
      { name: "__netfi_obo_recipient_uuid", value: "uuid-r2" },
    ];
    expect(readOboAttributes(order, names)).toMatchObject({ kind: "obo", attributes: { type: "obo", payerRepDid: "PAYER" } });
  });
});

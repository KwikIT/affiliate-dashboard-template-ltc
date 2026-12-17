// Reads an order's OBO attributes. Fails closed: anything missing, duplicated with different values
// or unknown is "invalid", never a best guess.
//
// Only the configured attribute names count. The obo_* link params (obo_rep_id, obo_selected_rep_id,
// …) can be edited in the URL, so they are ignored even if they reach the order.

import type { OboAttributeNames } from "./config";

// Shopify's REST note_attributes / GraphQL customAttributes shape.
export interface NoteAttribute {
  name?: unknown;
  value?: unknown;
}

export type OboType = "obo" | "ebo";

export interface OboAttributes {
  type: OboType;
  payerRepDid: string;
  // OBO only.
  recipientUuid: string | null;
  recipientName: string | null;
  // EBO only.
  sponsorRepDid: string | null;
  startedAt: string | null;
}

export type OboAttributeResult =
  // Not an OBO/EBO order (no type attribute).
  | { kind: "none" }
  | { kind: "invalid"; reason: string }
  | { kind: "obo"; attributes: OboAttributes };

export function readOboAttributes(noteAttributes: readonly NoteAttribute[] | null | undefined, names: OboAttributeNames): OboAttributeResult {
  const values = new Map<string, string>();
  for (const attribute of noteAttributes ?? []) {
    if (!attribute || typeof attribute.name !== "string") continue;
    const value = typeof attribute.value === "string" ? attribute.value.trim() : "";
    if (!value) continue;
    const seen = values.get(attribute.name);
    if (seen !== undefined && seen !== value) return { kind: "invalid", reason: `conflicting values for ${attribute.name}` };
    values.set(attribute.name, value);
  }

  const rawType = values.get(names.type);
  if (!rawType) return { kind: "none" };
  const type = rawType.toLowerCase();
  if (type !== "obo" && type !== "ebo") return { kind: "invalid", reason: `unknown ${names.type}` };

  const payerRepDid = values.get(names.payerRepDid) ?? null;
  if (!payerRepDid) return { kind: "invalid", reason: `${names.payerRepDid} is missing` };
  const recipientUuid = values.get(names.recipientUuid) ?? null;
  const sponsorRepDid = values.get(names.sponsorId) ?? null;
  if (type === "obo" && !recipientUuid) return { kind: "invalid", reason: `${names.recipientUuid} is missing` };
  if (type === "ebo" && !sponsorRepDid) return { kind: "invalid", reason: `${names.sponsorId} is missing` };

  return {
    kind: "obo",
    attributes: {
      type,
      payerRepDid,
      recipientUuid: type === "obo" ? recipientUuid : null,
      recipientName: values.get(names.recipientName) ?? null,
      sponsorRepDid: type === "ebo" ? sponsorRepDid : null,
      startedAt: values.get(names.startedAt) ?? null,
    },
  };
}

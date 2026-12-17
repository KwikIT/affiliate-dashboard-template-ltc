// Decides whether a placed OBO order is legitimate, and who it is for.
//
// Two callers, one decision:
//   - Shopify Flow, after each order (AVA's POST /api/obo/validate): the route checks the shared
//     secret with secretMatches, then calls validateObo with the fields Flow sends.
//   - The orders intake, on ingest: attributeOboOrder reads the stored attributes into the same input;
//     an "allowed" result attributes the order to recipientRepDid with payerRepDid recorded.
//
// Only OBO is decided here. EBO (enroll on behalf) belongs to the ebo package.

import { timingSafeEqual } from "node:crypto";
import { authorizeObo, type DownlineLookup } from "./authorize";
import { readOboAttributes, type NoteAttribute } from "./attributes";
import type { OboAttributeNames, TreeRule } from "./config";

export interface OboValidationInput {
  type?: unknown;
  payerRepDid?: unknown;
  recipientUuid?: unknown;
}

export type OboValidation =
  | { result: "allowed"; reason: string; payerRepDid: string; recipientRepDid: string }
  | { result: "rejected" | "incomplete" | "skipped"; reason: string };

export interface ValidateDeps {
  downline: DownlineLookup;
  // Brand hook: the RepDID that owns this wallet uuid, from the brand's wallet records. Null when it isn't linked to a rep.
  // Throw when the lookup itself fails, so the caller answers 502 instead of rejecting.
  resolveRecipientRepDid: (walletUuid: string) => Promise<string | null>;
  treeRule?: TreeRule;
}

// Throws when an upstream (downline, wallet lookup) can't answer. Callers answer 502 so Flow retries.
export async function validateObo(input: OboValidationInput, deps: ValidateDeps): Promise<OboValidation> {
  const type = str(input.type)?.toLowerCase();
  if (type === "ebo") return { result: "skipped", reason: "EBO orders are validated by the ebo package" };
  if (type !== "obo") return { result: "incomplete", reason: "type must be obo" };
  const payerRepDid = str(input.payerRepDid);
  if (!payerRepDid) return { result: "incomplete", reason: "payerRepDid is required" };
  const recipientUuid = str(input.recipientUuid);
  if (!recipientUuid) return { result: "incomplete", reason: "recipientUuid is required" };

  const recipientRepDid = await deps.resolveRecipientRepDid(recipientUuid);
  if (!recipientRepDid) return { result: "rejected", reason: "recipient wallet is not linked to a rep" };
  const auth = await authorizeObo(deps.downline, payerRepDid, recipientRepDid, { treeRule: deps.treeRule });
  if (!auth.ok) return { result: "rejected", reason: `recipient ${recipientRepDid} refused: ${auth.reason}` };
  return { result: "allowed", reason: "recipient is in the payer's downline", payerRepDid, recipientRepDid };
}

// The intake's resolver: decides a stored order from its attributes. Missing or inconsistent
// attributes give "incomplete" (no attribution), never a guess. Throws like validateObo.
export async function attributeOboOrder(
  noteAttributes: readonly NoteAttribute[] | null | undefined,
  names: OboAttributeNames,
  deps: ValidateDeps,
): Promise<OboValidation> {
  const read = readOboAttributes(noteAttributes, names);
  if (read.kind === "none") return { result: "skipped", reason: "not an OBO order" };
  if (read.kind === "invalid") return { result: "incomplete", reason: read.reason };
  const { type, payerRepDid, recipientUuid } = read.attributes;
  return validateObo({ type, payerRepDid, recipientUuid }, deps);
}

// Constant-time check of Flow's X-OBO-Secret. False when no secret is configured.
export function secretMatches(provided: string | null | undefined, expected: string | null | undefined): boolean {
  if (!expected || typeof provided !== "string" || !provided) return false;
  const a = Buffer.from(provided, "utf8");
  const b = Buffer.from(expected, "utf8");
  return a.length === b.length && timingSafeEqual(a, b);
}

function str(value: unknown): string | null {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

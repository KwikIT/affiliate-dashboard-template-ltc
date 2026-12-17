// Scope settings: env vars for what differs per deployment, code-level options for brand rules.
// Brand-agnostic: a brand's own placeholder IDs (e.g. an auto-generated prefix) are passed in, never hard-coded.

type Env = Record<string, string | undefined>;

// Which part of the downline a rep may see. "any": every level ByDesign reports (AVA). "direct": only reps
// whose parent is the rep, which needs a downline source that returns ParentRepDID. OPEN QUESTION per brand:
// ask the client. A downline source that sends no parent makes "direct" an empty downline.
export type TreeRule = "any" | "direct";

export interface ScopeConfig {
  treeRule: TreeRule;
  // RepDIDs that pass requireAdmin. Empty: nobody is an admin.
  adminRepDids: ReadonlySet<string>;
  // The shape a real RepDID has. Anything else is rejected by resolveRepDid.
  repDidPattern: RegExp;
  // Values that look like a RepDID but aren't one (defaults plus the brand's own, e.g. /^XX-/).
  placeholders: readonly RegExp[];
}

export interface ScopeConfigOptions {
  repDidPattern?: RegExp;
  // Added to DEFAULT_PLACEHOLDERS, never replacing them.
  placeholders?: RegExp[];
}

// Same default shape as the orders intake: letters, digits and dashes, up to 32 characters.
export const DEFAULT_REP_DID_PATTERN = /^[A-Za-z0-9-]{1,32}$/;

// Values an upstream or a form fills in when there is no rep: never a real RepDID.
export const DEFAULT_PLACEHOLDERS: readonly RegExp[] = [/^(null|undefined|none|unknown|pending|placeholder|test|tbd|n\/?a)$/i, /^0+$/, /^-+$/];

export function scopeConfig(env: Env = process.env, options: ScopeConfigOptions = {}): ScopeConfig {
  return {
    treeRule: treeRule(env.REP_SCOPE_TREE_RULE),
    adminRepDids: new Set((env.REP_SCOPE_ADMIN_REP_DIDS ?? "").split(",").map((id) => id.trim()).filter(Boolean)),
    repDidPattern: options.repDidPattern ?? DEFAULT_REP_DID_PATTERN,
    placeholders: [...DEFAULT_PLACEHOLDERS, ...(options.placeholders ?? [])],
  };
}

function treeRule(raw: string | undefined): TreeRule {
  const value = raw?.trim().toLowerCase();
  if (!value || value === "any") return "any";
  if (value === "direct") return "direct";
  throw new Error(`REP_SCOPE_TREE_RULE must be "any" or "direct", got "${raw}"`);
}

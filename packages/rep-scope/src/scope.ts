// The scope object: who the acting rep is, which reps are in their downline, and whether they're an admin.
// Build one per request (scopeFromSession), pass it to every query and every upstream call.
//
// The downline is a live ByDesign call, so it's loaded lazily, at most once per scope (per request),
// and shared by every check in that request: never once per row.

import { BffError, log } from "@kwikit/bff-core";
import type { DownlineMember } from "@kwikit/bydesign-client/genealogy";
import type { ScopeConfig, TreeRule } from "./config";
import { resolveRepDid, type SessionLike } from "./resolve";

// What scope needs from genealogy (createGenealogy in @kwikit/bydesign-client/genealogy).
export interface DownlineLoader {
  loadDownline(repDid: string): Promise<DownlineMember[]>;
}

export interface RepScope {
  // The acting rep's RepDID.
  readonly self: string;
  readonly isAdmin: boolean;
  readonly treeRule: TreeRule;
  // RepDIDs the rep may see besides themself, per the tree rule. Loaded on first use, then reused.
  // Throws when ByDesign fails: callers answer 502, never "allowed" or "empty".
  downlineIds(): Promise<ReadonlySet<string>>;
}

export interface ScopeDeps {
  genealogy: DownlineLoader;
  config: ScopeConfig;
}

// The three access shapes. "own": only the rep's own data. "downline": own plus their downline.
// "admin": anyone's, admins only. Admins get nothing extra under "own" or "downline".
export type Access = "own" | "downline" | "admin";

export function scopeFor(repDid: string, { genealogy, config }: ScopeDeps): RepScope {
  const self = repDid.trim();
  if (!self) throw new Error("scopeFor needs a RepDID: use scopeFromSession");
  let downline: Promise<ReadonlySet<string>> | undefined;

  return {
    self,
    isAdmin: config.adminRepDids.has(self),
    treeRule: config.treeRule,
    downlineIds() {
      downline ??= genealogy.loadDownline(self).then((members) => visibleIds(self, members, config.treeRule));
      // A failed load is not cached: the next request (a new scope) tries again.
      downline.catch(() => (downline = undefined));
      return downline;
    },
  };
}

// The request's scope, from the verified session. The usual entry point.
export function scopeFromSession(session: SessionLike | null | undefined, deps: ScopeDeps): RepScope {
  return scopeFor(resolveRepDid(session, deps.config), deps);
}

export async function canAccess(scope: RepScope, targetRepDid: string | null | undefined, access: Access = "downline"): Promise<boolean> {
  const target = targetRepDid?.trim();
  if (!target) return false;
  if (access === "admin") return scope.isAdmin;
  if (target === scope.self) return true;
  if (access === "own") return false;
  return (await scope.downlineIds()).has(target);
}

// For live upstream calls (ByDesign, Shopify) that target another rep, where no DB predicate can help.
// Returns the trimmed target; throws FORBIDDEN (403) and logs when it's out of scope.
export async function assertInScope(scope: RepScope, targetRepDid: string | null | undefined, access: Access = "downline"): Promise<string> {
  if (await canAccess(scope, targetRepDid, access)) return targetRepDid!.trim();
  log("warn", "scope.refused", { repDid: scope.self, targetRepDid: targetRepDid?.trim() || null, access });
  throw new BffError("FORBIDDEN");
}

export function requireAdmin(scope: RepScope): void {
  if (scope.isAdmin) return;
  log("warn", "scope.admin_refused", { repDid: scope.self });
  throw new BffError("FORBIDDEN");
}

export const DEFAULT_ADMIN_PREFIX = "/api/admin";

// True for the prefix itself and anything under it ("/api/admin", "/api/admin/users"), not "/api/administer".
export function isAdminPath(pathname: string, prefix: string = DEFAULT_ADMIN_PREFIX): boolean {
  const base = prefix.replace(/\/+$/, "");
  return pathname === base || pathname.startsWith(`${base}/`);
}

// For the app's route wrapper / middleware: every request under the admin prefix needs an admin.
export function guardAdminPrefix(pathname: string, scope: RepScope, prefix: string = DEFAULT_ADMIN_PREFIX): void {
  if (isAdminPath(pathname, prefix)) requireAdmin(scope);
}

function visibleIds(self: string, members: DownlineMember[], rule: TreeRule): ReadonlySet<string> {
  const ids = new Set<string>();
  let unknownParent = 0;
  for (const member of members) {
    if (member.repDid === self) continue;
    if (rule === "direct") {
      // Without the parent we can't tell a direct recruit from a deeper one: leave them out rather than guess.
      if (!member.parentRepDid) {
        unknownParent++;
        continue;
      }
      if (member.parentRepDid !== self) continue;
    }
    ids.add(member.repDid);
  }
  if (unknownParent) log("warn", "scope.tree_unknown", { repDid: self, members: unknownParent });
  return ids;
}

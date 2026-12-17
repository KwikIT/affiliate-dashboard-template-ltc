// Rep scope: may this rep see or act on rep X's data? The one layer every data access goes through.
// Framework-free: the app's routes build a scope per request and map errors to HTTP (bff-core errorResponse).

export { DEFAULT_PLACEHOLDERS, DEFAULT_REP_DID_PATTERN, scopeConfig, type ScopeConfig, type ScopeConfigOptions, type TreeRule } from "./config";
export { resolveRepDid, type SessionLike } from "./resolve";
export {
  DEFAULT_ADMIN_PREFIX,
  assertInScope,
  canAccess,
  guardAdminPrefix,
  isAdminPath,
  requireAdmin,
  scopeFor,
  scopeFromSession,
  type Access,
  type DownlineLoader,
  type RepScope,
  type ScopeDeps,
} from "./scope";
export {
  DEFAULT_PAYER_ATTRIBUTE,
  downlineOrders,
  ownOrders,
  placedForOthers,
  referredOrders,
  type PredicateShape,
  type ScopeColumn,
  type ScopePredicate,
} from "./predicates";
export { findUnscopedFiles, type SourceFile, type UnscopedCheck } from "./enforce";

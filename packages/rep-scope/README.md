# @kwikit/rep-scope

Central rep scope: may the signed-in rep see or act on rep X's data? Every data access goes through it.

- **One resolver** (`resolveRepDid`, `scopeFromSession`): the acting rep comes from the verified session only.
  Placeholders and malformed IDs are refused (defaults, plus the brand's own patterns).
- **Scope object** (`scopeFor`): `{ self, isAdmin, treeRule, downlineIds() }`. The downline comes from
  `@kwikit/bydesign-client/genealogy`, loaded lazily and at most once per scope (per request).
- **Query predicates** (`ownOrders`, `referredOrders`, `placedForOthers`, `downlineOrders`): ORM-agnostic data;
  `@kwikit/rep-scope/drizzle`'s `scopeWhere` turns them into a Drizzle `WHERE`.
- **Upstream calls** (`assertInScope`, `canAccess`): 403 (`FORBIDDEN`) for a target outside the scope, logged.
  Access shapes: `own`, `downline`, `admin`.
- **Admin** (`requireAdmin`, `guardAdminPrefix`): admins are `REP_SCOPE_ADMIN_REP_DIDS`.
- **Tripwire** (`findUnscopedFiles`): for the app's tests, flags files that touch a rep-keyed table without
  importing rep-scope.

Config: `REP_SCOPE_TREE_RULE=any|direct` (default `any`, **ask the client**), `REP_SCOPE_ADMIN_REP_DIDS`.

Framework-free. The skill is [integrate-scope](SKILL.md). The AVA review is in [AVA-REVIEW.md](AVA-REVIEW.md).

// A coarse static check for the app's test suite: every source file that touches a rep-keyed table must
// import @kwikit/rep-scope (and so build its WHERE from a scope predicate). The app reads its route,
// loader and server-action files and fails the test on any path this returns.
//
// It's a tripwire, not a proof: it catches the forgotten route, which is how scope bugs happen. Files that
// legitimately touch the tables without a rep (ingest, sync, migrations) go in `allow`, with a reason.

export interface SourceFile {
  path: string;
  source: string;
}

export interface UnscopedCheck {
  // Identifiers of rep-keyed tables as the code names them, e.g. ["shopifyOrders"].
  tables: string[];
  // Paths (exact, or ending with the entry) that may touch the tables without a scope.
  allow?: string[];
  // Defaults to "@kwikit/rep-scope" (the drizzle subpath counts too).
  scopeModule?: string;
}

export function findUnscopedFiles(files: SourceFile[], { tables, allow = [], scopeModule = "@kwikit/rep-scope" }: UnscopedCheck): string[] {
  if (!tables.length) throw new Error("findUnscopedFiles needs at least one table");
  const touches = new RegExp(`\\b(${tables.map(escape).join("|")})\\b`);
  const imports = new RegExp(`from\\s+["']${escape(scopeModule)}(/[\\w-]+)?["']`);
  return files
    .filter(({ path }) => !allow.some((entry) => path === entry || path.endsWith(entry)))
    .filter(({ source }) => touches.test(source) && !imports.test(source))
    .map(({ path }) => path);
}

function escape(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&");
}

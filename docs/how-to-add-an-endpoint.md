# How to add a back-office endpoint

The pattern every API## ticket copies (F1, LTC-2869). Worked examples on real data:
API04 rank progress (`src/server/bff/bydesign/rankProgress.ts`) and API06 current volumes
(`src/server/bff/bydesign/currentVolumes.ts`), both rendered by `src/app/(app)/dashboard/page.tsx`.
API27 personal orders shows the same pattern as a route (`src/app/api/orders/personal/route.ts`).

## The layers

| Layer | Where | Rule |
|---|---|---|
| ByDesign client | `src/server/bff/bydesign/client.ts` → `byDesignClient()` | One per instance. Throttled (`BYDESIGN_RATE_LIMIT`), retries 429/5xx, turns "HTTP 200 with an error inside" into `BffError` |
| Tenant call | `src/server/bff/bydesign/<topic>.ts` | NEWU's `api/Personal/*` calls and their types live here, never in `@kwikit/bydesign-client` (CI: `npm run check:package-scope`) |
| Loader | `src/server/bff/bydesign/<widget>.ts` or `src/server/bff/loaders/` | Takes a RepDID, returns a stable, page-shaped type. No session, no request |
| Scope | `src/server/scope.ts` → `requestScope(session)` | The only way to get the RepDID. Another rep's data needs `assertInScope` / a scope predicate |
| Entry point | Server component (`src/app/(app)/…/page.tsx`) or route (`src/app/api/…/route.ts`) | Session → scope → loader → response. Errors through `errorResponse` / a rep-safe message |

## Step by step

1. **Know the shape first.** Run discovery against the sandbox and save the shape next to the ticket:
   `npm run bydesign:discover -- --rep <sandboxRepDID> --paths tenant.txt --out tenant-shapes.json`.
   `npm run bydesign:try -- <command> <repDID>` prints one normalized wrapper result. No shape, no code.
2. **Use a wrapper if one exists** (`getRepInfo`, `getCommissions`, `getVolumeReport`, …, see
   `packages/bydesign-client/SKILL.md`). Otherwise add a typed tenant call:

   ```ts
   // src/server/bff/bydesign/personal.ts. Shape from the sandbox, rep <id>, <date>.
   export async function getThing(bd: ByDesignClient, repDID: string): Promise<Thing> {
     assertRepDID(repDID);
     const body = await bd.get<Thing | null>("api/Personal/Thing", { params: { repDID }, cache: true });
     if (!body) throw shapeError("empty thing");
     return body;
   }
   ```

   Always `bd.get` / `bd.post` (never `fetch`), leave empty params out, `post` only retries with `{ idempotent: true }`.
3. **Write the loader**: `loadThing(repDID, client = byDesignClient())`. Map ByDesign's fields to the page's
   type here. Show ByDesign's numbers, never recalculate comp values. Volume1 = CV, Volume2 = QV (NEWU).
4. **Wire the entry point.** The RepDID comes from the session, never from the URL or body:

   ```ts
   // src/app/api/thing/route.ts
   export const dynamic = "force-dynamic";
   export async function GET() {
     const session = await getSession();
     if (!session) return errorResponse(new BffError("FORBIDDEN"));
     try {
       const { self } = requestScope(session);
       return Response.json(await loadThing(self), { headers: { "Cache-Control": "private, no-store" } });
     } catch (err) {
       return errorResponse(err); // { error: { code, message, retryable } }; details stay in the logs
     }
   }
   ```

   For a page, call the loader inside the dashboard's `live(name, load)` helper so one failing widget shows a
   message and the rest of the page still renders.
5. **Another rep's data** (`/api/thing/[repDid]`): `await assertInScope(scope, repDid)` before any upstream
   call (403 outside the downline). For DB reads use the predicates (`ownOrders`, `downlineOrders`, …)
   from `@kwikit/rep-scope`. New rep-keyed table: add it to `REP_KEYED_TABLES` in
   `src/server/__tests__/scope-tripwire.test.ts`.
6. **Team-wide or history data** (many calls): don't call ByDesign live. Read the synced tables
   (`sync_*`, see `packages/sync-core/SKILL.md`) through a scope predicate.
7. **Test** with `@kwikit/bff-core/testing` (`startServer` + fixtures from the sandbox shape), like
   `src/server/bff/__tests__/dashboardLoaders.test.ts`. Cover: happy path, ByDesign error inside a 200,
   empty answer, and a 403 for an out-of-scope RepDID. Run `npm test`, `npm run typecheck`.

## Checklist for the PR

- [ ] Shape saved from the sandbox (or the ticket says why not)
- [ ] RepDID only from `requestScope(session)`; other reps through `assertInScope` / predicates
- [ ] No `api/Personal` or NetFi code inside `packages/*` (`npm run check:package-scope`)
- [ ] Errors through `errorResponse` / `live`; no bodies, headers or query strings in logs (PII)
- [ ] `NOT_CONFIGURED` when env is missing, not a crash
- [ ] Tests for success, upstream error, empty, 403

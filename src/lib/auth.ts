import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { devSessionsAllowed, readSession, type AuthContext, type Session } from "@kwikit/oidc-session";
import { authSettings } from "@/server/authSettings";
import { requestScope } from "@/server/scope";

export type { AuthContext, Session };

// The verified, unrevoked session, or null. This check, not the middleware's, is what grants access:
// every route handler, server action and server component that returns rep data must call it (or requireAuth).
export async function getSession(): Promise<Session | null> {
  const settings = authSettings();
  if (!settings) return null;
  const jar = await cookies();
  // Development-sign-in sessions count only on the development server (see oidc-session's dev.ts).
  return readSession(settings, jar.get(settings.cookies.session)?.value, { allowDev: devSessionsAllowed() });
}

// For pages: the signed-in rep, or a redirect to /login. Scope every back-end query by repDid.
// repDid comes from rep-scope's resolver (src/server/scope.ts): a placeholder or malformed RepDID
// throws FORBIDDEN instead of reaching ByDesign or a query.
export async function requireAuth(): Promise<AuthContext> {
  const session = await getSession();
  if (!session) redirect("/login");
  return { repDid: requestScope(session).self, sessionUser: session };
}

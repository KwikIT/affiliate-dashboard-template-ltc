import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { DEFAULT_RETURN_TO, devLoginRepDid, oidcConfig, safeReturnTo, sessionSecret } from "@kwikit/oidc-session";
import styles from "./login.module.css";

export const metadata: Metadata = { title: "Sign in" };

// Plain-language text for each /login?error=sso_failed&reason=<code>. The code is shown too, for support.
const REASONS: Record<string, string> = {
  provider: "NewULife sign-in couldn't complete your request. Try again in a moment.",
  session: "Your sign-in took too long or started in another tab or address. Start again from this page.",
  verify: "We couldn't confirm your NewULife sign-in. Try again.",
  provisioning: "You signed in, but we couldn't open your back office. Try again.",
  config: "Sign-in isn't set up for this site yet.",
  no_rep: "Your NewULife account isn't linked to a distributor ID yet. Call Member Support and we'll link it.",
};

function isConfigured() {
  try {
    return oidcConfig() !== null && sessionSecret() !== null;
  } catch {
    return false;
  }
}

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string; signedout?: string; error?: string; reason?: string }> }) {
  const session = await getSession();
  const sp = await searchParams;
  const next = safeReturnTo(sp.next) ?? DEFAULT_RETURN_TO;
  if (session) redirect(next);
  const configured = isConfigured();
  const reason = sp.error === "sso_failed" ? (sp.reason && sp.reason in REASONS ? sp.reason : "unknown") : null;
  const loginHref = `/api/auth/login?return_to=${encodeURIComponent(next)}`;
  // npm run dev (or DEV_LOGIN_ENABLED=1) + DEV_LOGIN_REP_DID; null everywhere else.\
  //  
  const devRep = devLoginRepDid();
  return (
    <div className={styles.page}>
      <aside className={styles.brandPanel} aria-hidden="true">
        <div className={styles.brandInner}>
          <img src="/assets/newulife-logo.svg" alt="" className={styles.logoOnDark} />
          <div className={styles.brandCopy}>
            <p className={styles.brandTagline}>Life. Balanced.</p>
            <p className={styles.brandBody}>Your commissions, your team and your orders in one place. Check your week in a glance, then get back to the people you serve.</p>
          </div>
          <dl className={styles.brandStats}>
            <div><dt>Bonus period</dt><dd>Saturday to Friday</dd></div>
            <div><dt>Qualification</dt><dd>Rolling 5 weeks</dd></div>
            <div><dt>Active</dt><dd>140 PV-Q</dd></div>
          </dl>
        </div>
      </aside>
      <main className={styles.formPanel}>
        <div className={styles.formInner}>
          <img src="/assets/newulife-logo.svg" alt="New U Life" className={styles.logoMobile} />
          <h1 className={styles.title}>Sign in to your back office</h1>
          <p className={styles.sub}>Use the same NewULife account you use for your wallet and the shop.</p>
          <div className={styles.form}>
            {!configured && <div className="nf-alert is-warning" role="status"><div><div className="nf-alert-title">SSO not configured</div><div className="nf-alert-body">Sign-in with NewULife isn't set up for this site yet.</div></div></div>}
            {configured && reason && <div className="nf-alert is-danger" role="alert"><div><div className="nf-alert-title">We couldn't sign you in</div><div className="nf-alert-body">{REASONS[reason] ?? "Something went wrong. Try again."} (Code: {reason})</div></div></div>}
            {configured && !reason && sp.signedout === "1" && <div className="nf-alert is-info" role="status"><div><div className="nf-alert-title">You're signed out</div><div className="nf-alert-body">Sign back in whenever you're ready.</div></div></div>}
            {configured
              ? <a href={loginHref} className="nf-btn is-primary" style={{ width: "100%" }}>Sign in with NewULife</a>
              : <button type="button" className="nf-btn is-primary" disabled style={{ width: "100%" }}>Sign in with NewULife</button>}
            {devRep && <a href={`/api/auth/dev-login?return_to=${encodeURIComponent(next)}`} className="nf-btn is-line" style={{ width: "100%" }}>Dev sign-in as {devRep}</a>}
          </div>
          <p className={styles.legal}>By signing in you agree to the Distributor Policies and Procedures. Need help? Call Member Support at 1-888-555-0198, Mon–Fri 8am–6pm MT.</p>
        </div>
      </main>
    </div>
  );
}

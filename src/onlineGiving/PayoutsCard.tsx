import React from "react";
import { loadConnectAndInitialize, type StripeConnectInstance } from "@stripe/connect-js";
import { ConnectBalances, ConnectComponentsProvider, ConnectPayoutsList } from "@stripe/react-connect-js";
import { givingCall } from "./OnlineGivingPage";

// Flock & Fund: the church's balance and payouts, drawn by Stripe's embedded components inside our page, so the
// treasurer never has to open Stripe. Figma: page "Online giving (staff)" (80:9): ready 90:7, loading 90:61,
// could not load 90:115. The server hands out a one-time key for the church's own Stripe account only
// (POST /giving/connect/session); Stripe asks the treasurer to sign in to Stripe before changing the bank account.
// Loaded lazily by OnlineGivingPage so Stripe's script is only fetched on this page.

interface Session { clientSecret: string; publishableKey: string }

const COULD_NOT_LOAD = "We couldn't get your balance from Stripe just now. Your gifts and payouts are safe; this is only the view.";

/** Our colours for Stripe's components, read from the page so the light and dark themes both match. */
export function stripeAppearance(el: Element | null) {
  const css = el ? getComputedStyle(el) : null;
  const v = (name: string, fallback: string) => (css?.getPropertyValue(name).trim() || fallback);
  return {
    overlays: "dialog" as const,
    variables: {
      fontFamily: v("--fhg-sans", "Inter, \"Segoe UI\", system-ui, sans-serif"),
      fontSizeBase: "15px",
      spacingUnit: "10px",
      borderRadius: v("--fhg-radius-md", "10px"),
      buttonBorderRadius: v("--fhg-radius-md", "10px"),
      colorPrimary: v("--fhg-bg-brand", "#2B4C7E"),
      colorBackground: v("--fhg-bg-surface", "#FFFFFF"),
      offsetBackgroundColor: v("--fhg-bg-subtle", "#F6F4F0"),
      colorText: v("--fhg-text-primary", "#1A1917"),
      colorSecondaryText: v("--fhg-text-secondary", "#6B675F"),
      colorBorder: v("--fhg-border-default", "#DCD8CF"),
      colorDanger: v("--fhg-text-danger", "#C0392B"),
      actionPrimaryColorText: v("--fhg-text-brand", "#2B4C7E"),
      buttonPrimaryColorBackground: v("--fhg-bg-brand", "#2B4C7E"),
      buttonPrimaryColorBorder: v("--fhg-bg-brand", "#2B4C7E"),
      buttonPrimaryColorText: v("--fhg-text-on-brand", "#FFFFFF"),
      buttonSecondaryColorBackground: v("--fhg-bg-surface", "#FFFFFF"),
      buttonSecondaryColorBorder: v("--fhg-border-brand", "#2B4C7E"),
      buttonSecondaryColorText: v("--fhg-text-brand", "#2B4C7E"),
      formAccentColor: v("--fhg-bg-brand", "#2B4C7E")
    }
  };
}

const Skeleton: React.FC = () => (
  <div data-testid="payouts-loading" role="status" style={{ display: "grid", gap: 10 }}>
    {[40, 90, 70, 90, 60].map((w, i) => <span key={i} aria-hidden="true" style={{ display: "block", height: 14, width: `${w}%`, borderRadius: "var(--fhg-radius-sm)", background: "var(--fhg-bg-muted)" }} />)}
    <span className="fhg-muted">Getting your balance from Stripe…</span>
  </div>
);

export const PayoutsCard: React.FC = () => {
  const cardRef = React.useRef<HTMLElement>(null);
  const [attempt, setAttempt] = React.useState(0);
  const [instance, setInstance] = React.useState<StripeConnectInstance | null>(null);
  const [failed, setFailed] = React.useState<string | null>(null);
  const [shown, setShown] = React.useState({ balances: false, payouts: false });
  const started = React.useRef({ balances: false, payouts: false });

  React.useEffect(() => {
    let cancelled = false;
    setInstance(null); setFailed(null); setShown({ balances: false, payouts: false });
    started.current = { balances: false, payouts: false };
    givingCall<Session>("POST", "/connect/session").then((first) => {
      if (cancelled) return;
      // Stripe asks again when a key runs out; each key works once, so every later ask gets a new one.
      let spare: string | null = first.clientSecret;
      const fetchClientSecret = async () => {
        if (spare) { const s = spare; spare = null; return s; }
        return (await givingCall<Session>("POST", "/connect/session")).clientSecret;
      };
      setInstance(loadConnectAndInitialize({ publishableKey: first.publishableKey, fetchClientSecret, locale: "en-US", appearance: stripeAppearance(cardRef.current) }));
    }).catch((e: Error) => { if (!cancelled) setFailed(e.message || COULD_NOT_LOAD); });
    return () => { cancelled = true; };
  }, [attempt]);

  // Stripe shows its own message for most load problems; before anything of Stripe's is on screen, we must.
  const onLoadError = (which: "balances" | "payouts") => () => { if (!started.current[which]) setFailed(COULD_NOT_LOAD); };
  const loading = !failed && (!instance || !shown.balances);

  return (
    <section ref={cardRef} className="fhg-card" data-testid="payouts-card" style={{ display: "grid", gap: 16 }}>
      <h2 className="fhg-h2" style={{ margin: 0 }}>Balance and payouts</h2>
      <p className="fhg-muted" style={{ margin: 0 }}>Straight from your church's Stripe account. Stripe pays gifts into your bank a few days after they're given.</p>
      {failed ? (
        <div className="fhg-note bad" role="alert" data-testid="payouts-error" style={{ display: "grid", gap: 12, marginTop: 0 }}>
          <span>{COULD_NOT_LOAD}</span>
          {failed !== COULD_NOT_LOAD && <span className="fhg-small" data-testid="payouts-reason">{failed}</span>}
          <div><button className="fhg-btn small" data-testid="payouts-retry" onClick={() => setAttempt((n) => n + 1)}>Try again</button></div>
        </div>
      ) : (
        <>
          {loading && <Skeleton />}
          {instance && (
            <ConnectComponentsProvider connectInstance={instance}>
              <div style={{ display: "grid", gap: 24, minWidth: 0 }}>
                <div data-testid="payouts-balances">
                  <ConnectBalances onLoaderStart={() => { started.current.balances = true; setShown((s) => ({ ...s, balances: true })); }} onLoadError={onLoadError("balances")} />
                </div>
                <div data-testid="payouts-list">
                  <ConnectPayoutsList onLoaderStart={() => { started.current.payouts = true; setShown((s) => ({ ...s, payouts: true })); }} onLoadError={onLoadError("payouts")} />
                </div>
              </div>
            </ConnectComponentsProvider>
          )}
          {!loading && <p className="fhg-small fhg-muted" style={{ margin: 0 }}>To change the bank account, Stripe asks you to sign in to Stripe first. That window is Stripe's own.</p>}
        </>
      )}
    </section>
  );
};

export default PayoutsCard;

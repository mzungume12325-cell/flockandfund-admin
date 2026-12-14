import React from "react";
import { Navigate, useSearchParams } from "react-router-dom";
import { ApiHelper } from "@churchapps/apphelper";
import "../accounting/accounting.css";
import { Badge, ErrorNote, Loading, PageTop, useLoad } from "../accounting/ui";

// Flock & Fund: "Online giving". The church opens its own Stripe account through Stripe's sign-up page and comes back
// here. Figma: page "Online giving (staff)" (80:9): not started 81:6, details needed 81:53, in review 81:87, ready 81:121,
// ready with balance and payouts 90:7 (loading 90:61, could not load 90:115; see PayoutsCard).
// The server answers available: false until our Stripe platform keys are set, and then this page sends people back
// to Settings.

export interface GivingState {
  available: boolean;
  state: "off" | "not_started" | "needs_details" | "in_review" | "ready";
  accountId: string | null;
  cards: boolean;
  bank: boolean;
  stillNeeded: string[];
  testMode: boolean;
}

export async function givingCall<T>(method: "GET" | "POST", path: string): Promise<T> {
  const api = ApiHelper.getConfig("GivingApi");
  let res: Response;
  try {
    res = await fetch((api?.url ?? "") + path, {
      method,
      headers: { Authorization: `Bearer ${api?.jwt ?? ""}`, ...(method === "POST" ? { "Content-Type": "application/json" } : {}) },
      body: method === "POST" ? "{}" : undefined
    });
  } catch {
    throw new Error("Couldn't reach the server. Check your connection and try again.");
  }
  const data = await res.json().catch(() => null);
  if (!res.ok) throw new Error((data as { error?: string } | null)?.error || "Something went wrong. Please try again.");
  return data as T;
}

export const things = (n: number) => (n === 0 ? "Nothing" : n === 1 ? "1 thing" : `${n} things`);
// Stripe's embedded components are only fetched once a church is ready and opens this page.
const PayoutsCard = React.lazy(() => import("./PayoutsCard"));

const SUB = "Take card and bank gifts on your church's own Stripe account.";

const Step: React.FC<{ n: number; title: string; children?: React.ReactNode }> = ({ n, title, children }) => (
  <div style={{ display: "flex", gap: 12, alignItems: "flex-start" }}>
    <span aria-hidden="true" style={{ flex: "0 0 28px", height: 28, borderRadius: 999, background: "var(--fhg-bg-brand-subtle)", color: "var(--fhg-text-brand)", font: "600 15px/28px var(--fhg-sans)", textAlign: "center" }}>{n}</span>
    <div><strong style={{ display: "block" }}>{title}</strong>{children && <span className="fhg-muted">{children}</span>}</div>
  </div>
);

const GoodToKnow: React.FC = () => (
  <section className="fhg-card">
    <h2 className="fhg-h2" style={{ marginBottom: 8 }}>Good to know</h2>
    <ul className="fhg-muted" style={{ margin: 0, paddingLeft: 20, display: "grid", gap: 8 }}>
      <li>Gifts go straight to your church's bank account. We never hold your money.</li>
      <li>Stripe charges your church its own card fee.</li>
      <li>Givers can choose to cover the fees, so the church gets the whole gift.</li>
    </ul>
  </section>
);

export const OnlineGivingPage: React.FC = () => {
  const load = useLoad(() => givingCall<GivingState>("GET", "/connect/status"));
  const [params] = useSearchParams();
  const [error, setError] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);
  const state = load.data;

  if (load.error) return <div className="fhg"><div className="fhg-body"><ErrorNote error={load.error} /></div></div>;
  if (!state) return <div className="fhg"><Loading /></div>;
  if (!state.available) return <Navigate to="/settings" replace />;

  const back = { to: "/settings", label: "Settings" };
  const toStripe = async () => {
    setBusy(true); setError(null);
    try {
      const link = await givingCall<{ url: string }>("POST", "/connect/link");
      window.location.assign(link.url);
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  };
  const testNote = state.testMode && <div className="fhg-note plain" data-testid="giving-test" style={{ marginTop: 0 }}>Test mode: no real money moves.</div>;

  if (state.state === "not_started") {
    return (
      <div className="fhg">
        <PageTop title="Online giving" back={back} sub={SUB} />
        <div className="fhg-body">
          <div className="fhg-cols">
            <div className="fhg-stack">
              {testNote}
              <section className="fhg-card" style={{ display: "grid", gap: 16 }}>
                <h2>Set up online giving</h2>
                <p className="fhg-muted" style={{ margin: 0 }}>Your church gets its own Stripe account. Stripe handles the cards and pays your bank directly.</p>
                <Step n={1} title="Fill in Stripe's form">About ten minutes, on Stripe's secure page.</Step>
                <Step n={2} title="Stripe checks your details">Usually a day or two.</Step>
                <Step n={3} title="Start taking gifts">They land in your books by themselves.</Step>
                <div style={{ display: "flex", gap: 12, alignItems: "center", flexWrap: "wrap" }}>
                  <button className="fhg-btn primary" data-testid="giving-start" onClick={toStripe} disabled={busy}>{busy ? "Opening Stripe…" : "Set up with Stripe"}</button>
                  <span className="fhg-small fhg-muted">Have your church's tax number (EIN) and bank details ready.</span>
                </div>
                <ErrorNote error={error} />
              </section>
            </div>
            <aside className="fhg-stack"><GoodToKnow /></aside>
          </div>
        </div>
      </div>
    );
  }

  const ready = state.state === "ready";
  const review = state.state === "in_review";
  const title = ready ? "Online giving is on" : review ? "Stripe is checking your details" : "Stripe needs a few more details";
  const label = ready ? "Ready" : review ? "In review" : "Not finished";
  const cameBack = params.get("stripe") === "back" && !ready;
  return (
    <div className="fhg">
      <PageTop title="Online giving" back={back} sub={SUB} />
      <div className="fhg-body">
        <div className="fhg-cols">
          <div className="fhg-stack">
            {testNote}
            <section className="fhg-card" data-testid="giving-card" style={{ display: "grid", gap: 16 }}>
              <div style={{ display: "flex", gap: 12, alignItems: "center", flexWrap: "wrap" }}>
                <span style={{ font: "600 28px/1.25 var(--fhg-serif)" }}>{title}</span>
                <span data-testid="giving-status"><Badge tone={ready ? "success" : "accent"}>{label}</Badge></span>
              </div>
              {ready && <p className="fhg-muted" style={{ margin: 0 }}>Gifts go to your church's Stripe account, and into your books by themselves.</p>}
              {review && <p className="fhg-muted" style={{ margin: 0 }}>Stripe has everything it asked for. This usually takes a day or two. You don't need to do anything: this page will say when you're ready.</p>}
              {!ready && !review && (
                <>
                  <p className="fhg-muted" style={{ margin: 0 }}>{cameBack ? "Thanks. Stripe still needs a little more before it can switch gifts on." : "You started Stripe's form but it isn't finished. Nothing is lost: pick up where you left off."}</p>
                  <div><button className="fhg-btn primary" data-testid="giving-finish" onClick={toStripe} disabled={busy}>{busy ? "Opening Stripe…" : "Finish with Stripe"}</button></div>
                  <ErrorNote error={error} />
                </>
              )}
              <div style={{ borderTop: "1px solid var(--fhg-border-default)", paddingTop: 8 }}>
                {ready ? (
                  <>
                    <div className="fhg-kv"><span className="fhg-muted">Cards</span><b data-testid="giving-cards">{state.cards ? "On" : "Not yet"}</b></div>
                    <div className="fhg-kv"><span className="fhg-muted">Bank gifts</span><b data-testid="giving-bank">{state.bank ? "On" : "Not yet"}</b></div>
                  </>
                ) : (
                  <div className="fhg-kv"><span className="fhg-muted">Still needed</span><b data-testid="giving-needed">{things(state.stillNeeded.length)}</b></div>
                )}
              </div>
            </section>
            {ready && (
              <React.Suspense fallback={<section className="fhg-card"><p className="fhg-muted" role="status" style={{ margin: 0 }}>Getting your balance from Stripe…</p></section>}>
                <PayoutsCard />
              </React.Suspense>
            )}
          </div>
          <aside className="fhg-stack"><GoodToKnow /></aside>
        </div>
      </div>
    </div>
  );
};

export default OnlineGivingPage;

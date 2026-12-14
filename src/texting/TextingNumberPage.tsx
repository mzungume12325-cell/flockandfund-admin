import React from "react";
import { Link, Navigate } from "react-router-dom";
import { ApiHelper } from "@churchapps/apphelper";
import "../accounting/accounting.css";
import { Badge, ErrorNote, Field, Loading, PageTop, useLoad } from "../accounting/ui";

// Flock & Fund: "Get a texting number". The church fills in one short form; the server gets the number and deals with
// the phone carriers. Figma: page "Texting (staff)" (73:2): not set up 73:3, details 73:50, waiting 73:150, ready 73:186,
// needs a correction 73:218. The server answers available: false until our Telnyx key is set, and then this page sends
// people back to Settings.

interface Details {
  legalName: string; address1: string; city: string; state: string; zip: string; website: string;
  contactFirstName: string; contactLastName: string; contactEmail: string; contactPhone: string; ein: string; monthlyVolume: string;
}
export interface NumberState {
  available: boolean;
  status: "none" | "starting" | "waiting" | "ready" | "needs_fix";
  phoneNumber: string | null;
  reason: string | null;
  requestedAt: string | null;
  details: Details | null;
  sentThisMonth: number;
}
type FieldError = { field: string; message: string };

export async function numberCall(method: "GET" | "POST", body?: unknown): Promise<NumberState> {
  const api = ApiHelper.getConfig("MessagingApi");
  let res: Response;
  try {
    res = await fetch((api?.url ?? "") + "/texting/number", {
      method,
      headers: { Authorization: `Bearer ${api?.jwt ?? ""}`, ...(body !== undefined ? { "Content-Type": "application/json" } : {}) },
      body: body !== undefined ? JSON.stringify(body) : undefined
    });
  } catch {
    throw new Error("Couldn't reach the server. Check your connection and try again.");
  }
  const data = await res.json().catch(() => null);
  if (!res.ok) {
    const e = new Error((data as { error?: string } | null)?.error || "Something went wrong. Please try again.") as Error & { errors?: FieldError[] };
    e.errors = (data as { errors?: FieldError[] } | null)?.errors;
    throw e;
  }
  return data as NumberState;
}

export const prettyNumber = (n: string | null) => {
  const d = (n || "").replace(/\D/g, "").replace(/^1(?=\d{10}$)/, "");
  return d.length === 10 ? `(${d.slice(0, 3)}) ${d.slice(3, 6)}-${d.slice(6)}` : n || "";
};
const longDay = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString(undefined, { month: "long", day: "numeric" }) : "");

const VOLUMES: [string, string][] = [["100", "Up to 100"], ["1,000", "Up to 1,000"], ["10,000", "Up to 10,000"]];
const BLANK: Details = { legalName: "", address1: "", city: "", state: "", zip: "", website: "", contactFirstName: "", contactLastName: "", contactEmail: "", contactPhone: "", ein: "", monthlyVolume: "1,000" };
const SUB = "Send texts to your people from a number that belongs to your church.";

const Step: React.FC<{ n: number; title: string; children?: React.ReactNode }> = ({ n, title, children }) => (
  <div style={{ display: "flex", gap: 12, alignItems: "flex-start" }}>
    <span aria-hidden="true" style={{ flex: "0 0 28px", height: 28, borderRadius: 999, background: "var(--fhg-bg-brand-subtle)", color: "var(--fhg-text-brand)", font: "600 15px/28px var(--fhg-sans)", textAlign: "center" }}>{n}</span>
    <div><strong style={{ display: "block" }}>{title}</strong>{children && <span className="fhg-muted">{children}</span>}</div>
  </div>
);

const GoodToKnow: React.FC<{ extra?: string }> = ({ extra }) => (
  <section className="fhg-card">
    <h2 className="fhg-h2" style={{ marginBottom: 8 }}>Good to know</h2>
    <ul className="fhg-muted" style={{ margin: 0, paddingLeft: 20, display: "grid", gap: 8 }}>
      <li>Texts only go to people who agreed to get them.</li>
      <li>Anyone can reply STOP and they are taken off straight away.</li>
      <li>You never need another account or another app.</li>
      {extra && <li>{extra}</li>}
    </ul>
  </section>
);

export const TextingNumberPage: React.FC = () => {
  const load = useLoad(() => numberCall("GET"));
  const [editing, setEditing] = React.useState(false);
  const [form, setForm] = React.useState<Details>(BLANK);
  const [promise, setPromise] = React.useState(false);
  const [errors, setErrors] = React.useState<FieldError[]>([]);
  const [error, setError] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);
  const state = load.data;

  React.useEffect(() => { if (state?.details) setForm({ ...BLANK, ...state.details }); }, [state]);

  if (load.error) return <div className="fhg"><div className="fhg-body"><ErrorNote error={load.error} /></div></div>;
  if (!state) return <div className="fhg"><Loading /></div>;
  if (!state.available && state.status === "none") return <Navigate to="/settings#texting" replace />;

  const back = { to: "/settings#texting", label: "Settings" };
  const set = (k: keyof Details) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setForm((f) => ({ ...f, [k]: e.target.value }));
  const bad = (k: string) => errors.find((e) => e.field === k)?.message;
  const input = (k: keyof Details, label: string, extra?: React.InputHTMLAttributes<HTMLInputElement>) => (
    <Field label={label}>
      <input className="fhg-input" data-testid={"number-" + k} value={form[k]} onChange={set(k)} aria-invalid={!!bad(k)} {...extra} />
      {bad(k) && <span className="fhg-small" style={{ color: "var(--fhg-text-danger)" }}>{bad(k)}</span>}
    </Field>
  );

  const send = async () => {
    setBusy(true); setError(null); setErrors([]);
    try {
      const next = await numberCall("POST", { ...form, promise });
      load.setData(next);
      setEditing(false);
      setPromise(false);
    } catch (e) {
      const err = e as Error & { errors?: FieldError[] };
      setErrors(err.errors || []);
      setError(err.errors?.length ? (err.errors.length === 1 ? err.message : `${err.errors.length} things need another look. They are marked below.`) : err.message);
    } finally { setBusy(false); }
  };

  // The short form: first request, a retry after a hiccup, or a correction the carriers asked for.
  if (editing || state.status === "starting") {
    const fixing = state.status === "needs_fix";
    return (
      <div className="fhg">
        <PageTop title="A few details for the phone carriers" back={back} sub="The carriers want to know who is texting. We filled in what we know. Check it and add your tax number." />
        <div className="fhg-body">
          <div className="fhg-cols">
            <div className="fhg-stack">
              <section className="fhg-card" style={{ display: "grid", gap: 12 }}>
                <h2>Your church</h2>
                {input("legalName", "Legal name of the church")}
                <div className="fhg-fields" style={{ alignItems: "start" }}>{input("address1", "Street address")}{input("city", "City")}</div>
                <div className="fhg-fields" style={{ alignItems: "start" }}>{input("state", "State")}{input("zip", "ZIP code", { inputMode: "numeric" })}{input("website", "Website")}</div>
              </section>
              <section className="fhg-card" style={{ display: "grid", gap: 12 }}>
                <h2>Who the carriers can contact</h2>
                <div className="fhg-fields" style={{ alignItems: "start" }}>{input("contactFirstName", "First name")}{input("contactLastName", "Last name")}</div>
                <div className="fhg-fields" style={{ alignItems: "start" }}>{input("contactEmail", "Email", { type: "email" })}{input("contactPhone", "Mobile phone", { type: "tel" })}</div>
              </section>
              <section className="fhg-card" style={{ display: "grid", gap: 12 }}>
                <h2>Tax number</h2>
                <div className="fhg-fields" style={{ alignItems: "start" }}>
                  {input("ein", "EIN (9 digits)", { inputMode: "numeric", placeholder: "12-3456789" })}
                  <p className="fhg-small fhg-muted" style={{ margin: "26px 0 0" }}>It is on the letter the IRS sent when the church got its number. We only pass it to the phone carriers.</p>
                </div>
              </section>
              <section className="fhg-card" style={{ display: "grid", gap: 12 }}>
                <h2>How you will use it</h2>
                <div className="fhg-fields" style={{ alignItems: "start" }}>
                  <Field label="About how many texts a month?">
                    <select className="fhg-input" data-testid="number-monthlyVolume" value={form.monthlyVolume} onChange={set("monthlyVolume")}>{VOLUMES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
                  </Field>
                  <span />
                </div>
                <label style={{ display: "flex", gap: 12, alignItems: "flex-start", marginTop: 4, cursor: "pointer" }}>
                  <input type="checkbox" className="fhg-check" data-testid="number-promise" checked={promise} onChange={(e) => setPromise(e.target.checked)} />
                  <span>We will only text people who asked to get texts from our church.{bad("promise") && <span className="fhg-small" style={{ display: "block", color: "var(--fhg-text-danger)" }}>{bad("promise")}</span>}</span>
                </label>
              </section>
            </div>
            <aside className="fhg-stack" style={{ gap: 12 }}>
              <section className="fhg-card" style={{ display: "grid", gap: 16 }}>
                <h2 className="fhg-h2">What happens next</h2>
                <Step n={1} title={fixing ? "You keep the same number" : "We pick a toll-free number for you"} />
                <Step n={2} title="The carriers check your details" />
                <Step n={3} title="This page says Ready, usually within a few days" />
              </section>
              <button className="fhg-btn primary wide" data-testid="number-send" onClick={send} disabled={busy}>{busy ? "Sending…" : fixing ? "Send it again" : "Ask for my number"}</button>
              {state.status !== "starting" && <button className="fhg-btn wide" onClick={() => { setEditing(false); setErrors([]); setError(null); }} disabled={busy}>Cancel</button>}
              <ErrorNote error={error} />
              <p className="fhg-small fhg-muted">Nothing is sent to anyone in your church yet.</p>
            </aside>
          </div>
        </div>
      </div>
    );
  }

  if (state.status === "none") {
    return (
      <div className="fhg">
        <PageTop title="Texting" back={back} sub={SUB} />
        <div className="fhg-body">
          <div className="fhg-cols">
            <div className="fhg-stack">
              <section className="fhg-card" style={{ display: "grid", gap: 16 }}>
                <h2>Get a texting number</h2>
                <p className="fhg-muted" style={{ margin: 0 }}>Your church gets its own toll-free number. People see the same number every time you text them.</p>
                <p className="fhg-muted" data-testid="number-price" style={{ margin: 0 }}>The number is $5 a month. Each text costs what the phone carriers charge us, about 1 cent.</p>
                <Step n={1} title="Check a short form">We fill in what we already know about your church.</Step>
                <Step n={2} title="Wait for the phone carriers">They approve every new number. It takes a few days.</Step>
                <Step n={3} title="Start texting">One person, a group, or everyone.</Step>
                <div style={{ display: "flex", gap: 12, alignItems: "center", flexWrap: "wrap" }}>
                  <button className="fhg-btn primary" data-testid="number-start" onClick={() => setEditing(true)}>Get a texting number</button>
                  <span className="fhg-small fhg-muted">Have your church's tax number (EIN) ready.</span>
                </div>
              </section>
              <section className="fhg-card">
                <strong style={{ display: "block" }}>Already use another texting service?</strong>
                <Link className="fhg-link" to="/settings#texting">Connect it instead</Link>
              </section>
            </div>
            <aside className="fhg-stack"><GoodToKnow /></aside>
          </div>
        </div>
      </div>
    );
  }

  const tone = state.status === "ready" ? "success" : state.status === "needs_fix" ? "danger" : "accent";
  const label = state.status === "ready" ? "Ready" : state.status === "needs_fix" ? "Needs a correction" : "Waiting for approval";
  return (
    <div className="fhg">
      <PageTop title="Texting" back={back} sub={SUB} />
      <div className="fhg-body">
        <div className="fhg-cols">
          <div className="fhg-stack">
            <section className="fhg-card" data-testid="number-card" style={{ display: "grid", gap: 16 }}>
              <div style={{ display: "flex", gap: 12, alignItems: "center", flexWrap: "wrap" }}>
                <span style={{ font: "600 28px/1.25 var(--fhg-serif)" }} data-testid="number-phone">{prettyNumber(state.phoneNumber)}</span>
                <span data-testid="number-status"><Badge tone={tone}>{label}</Badge></span>
              </div>
              {state.status === "waiting" && <p className="fhg-muted" style={{ margin: 0 }}>We sent your details to the phone carriers on {longDay(state.requestedAt)}. This takes a few days, sometimes longer. You don't need to do anything. Come back to this page to see the answer.</p>}
              {state.status === "ready" && <p className="fhg-muted" style={{ margin: 0 }}>Your number is approved. Send a text from any person's page or from a group.</p>}
              {state.status === "needs_fix" && (
                <>
                  <p className="fhg-muted" style={{ margin: 0 }}>The phone carriers could not approve the number yet. This is what they said:</p>
                  <div className="fhg-note bad plain" style={{ marginTop: 0 }} data-testid="number-reason">{state.reason || "They did not give a reason. Check that the church's legal name and tax number are exactly as the IRS has them."}</div>
                  <div><button className="fhg-btn primary" data-testid="number-fix" onClick={() => setEditing(true)}>Fix the details and send again</button></div>
                </>
              )}
              {state.status !== "needs_fix" && (
                <div style={{ borderTop: "1px solid var(--fhg-border-default)", paddingTop: 8 }}>
                  {state.status === "ready" && <div className="fhg-kv"><span className="fhg-muted">Texts sent this month</span><b data-testid="number-sent">{state.sentThisMonth}</b></div>}
                  <div className="fhg-kv"><span className="fhg-muted">{state.status === "ready" ? "In the name of" : "Sent in the name of"}</span><b>{state.details?.legalName}</b></div>
                  {state.status === "waiting" && <div className="fhg-kv"><span className="fhg-muted">Contact person</span><b>{state.details?.contactFirstName} {state.details?.contactLastName}</b></div>}
                </div>
              )}
            </section>
          </div>
          <aside className="fhg-stack"><GoodToKnow extra={state.status === "waiting" ? "You can't send texts until the number is approved." : state.status === "needs_fix" ? "You keep the same number while you fix it." : undefined} /></aside>
        </div>
      </div>
    </div>
  );
};

export default TextingNumberPage;

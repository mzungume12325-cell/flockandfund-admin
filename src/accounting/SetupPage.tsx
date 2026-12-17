import React from "react";
import { Link } from "react-router-dom";
import { ApiHelper, UserHelper } from "@churchapps/apphelper";
import { acctGet, acctPost, type Chart, type GivingFund, type Status } from "./api";
import { firstOfMonth, longDate, money, parseMoney } from "./format";
import { access } from "./access";
import { Badge, ErrorNote, Field, Loading, PageTop, useLoad } from "./ui";

// Figma: Treasurer / "Switch on accounting — desktop" (42:100).

type Kind = "general" | "restricted" | "unrestricted";
const MONTHS = [
  "January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"
];

function timeZones(chosen?: string): string[] {
  const mine = Intl.DateTimeFormat().resolvedOptions().timeZone;
  let all: string[] = [];
  try { all = (Intl as unknown as { supportedValuesOf(k: string): string[] }).supportedValuesOf("timeZone"); } catch { /* older browser */ }
  return [
    ...new Set([
      // The chosen zone is always listed, so a stored value outside the browser's list (such as "UTC") still shows.
      ...(chosen ? [chosen] : []), mine, "America/New_York", "America/Chicago", "America/Denver", "America/Phoenix", "America/Los_Angeles", "America/Anchorage", "Pacific/Honolulu", ...all
    ])
  ];
}

const realZone = (z: unknown): string | null => {
  if (typeof z !== "string" || !z) return null;
  try { new Intl.DateTimeFormat("en-US", { timeZone: z }); return z; } catch { return null; }
};

/** The church's own time zone, else its first campus's that has one; null when neither is set. */
async function churchTimeZone(): Promise<string | null> {
  const churchId = UserHelper.currentUserChurch?.church?.id;
  const church = churchId ? await ApiHelper.get("/churches/" + churchId, "MembershipApi").catch(() => null) as { timeZone?: string } | null : null;
  const own = realZone(church?.timeZone);
  if (own) return own;
  const campuses = await ApiHelper.get("/campuses", "MembershipApi").catch(() => []) as { timezone?: string }[];
  return (Array.isArray(campuses) ? campuses : []).map((c) => realZone(c.timezone)).find(Boolean) ?? null;
}

export const SetupPage: React.FC<{ status: Status; onDone: () => void }> = ({ status, onDone }) => {
  // Switched on but no bank account: the first step stopped partway last time, so it is shown again.
  const halfDone = status.enabled && status.setupDone === false;
  return status.enabled && !halfDone ? <StartStep status={status} onDone={onDone} /> : <SwitchOnStep onDone={onDone} resume={halfDone ? status.settings : undefined} />;
};

const SwitchOnStep: React.FC<{ onDone: () => void; resume?: Status["settings"] }> = ({ onDone, resume }) => {
  const funds = useLoad(() => acctGet<GivingFund[]>("/setup/giving-funds"));
  const [timeZone, setTimeZone] = React.useState(() => resume?.timeZone ?? Intl.DateTimeFormat().resolvedOptions().timeZone);
  // Start from the church's or campus's time zone rather than this computer's (which may be set to UTC); a choice made meanwhile wins.
  const zonePicked = React.useRef(false);
  React.useEffect(() => {
    if (resume) return;
    let live = true;
    churchTimeZone().then((z) => { if (live && z && !zonePicked.current) setTimeZone(z); });
    return () => { live = false; };
  }, [resume]);
  const [month, setMonth] = React.useState(resume?.fiscalYearStartMonth ?? 1);
  const [bankName, setBankName] = React.useState("");
  const [last4, setLast4] = React.useState("");
  const [kinds, setKinds] = React.useState<Record<string, Kind>>({});
  const [error, setError] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);
  const mayClose = access().close;

  // A fund called "General…" is the usual main fund; the treasurer can change it.
  React.useEffect(() => {
    if (!funds.data) return;
    const main = funds.data.find((f) => /general|tithe/i.test(f.name)) ?? funds.data[0];
    setKinds(Object.fromEntries(funds.data.map((f) => [f.id, f.id === main?.id ? "general" : "unrestricted"])) as Record<string, Kind>);
  }, [funds.data]);

  if (funds.error) return <div className="fhg-body"><ErrorNote error={funds.error} /></div>;
  if (!funds.data) return <Loading />;

  const setKind = (id: string, kind: Kind) => setKinds((k) => {
    const next = { ...k, [id]: kind };
    // Only one main fund: choosing a new one turns the old one into a fund of its own.
    if (kind === "general") for (const other of Object.keys(next)) if (other !== id && next[other] === "general") next[other] = "unrestricted";
    return next;
  });

  const save = async () => {
    setError(null);
    if (last4 && !/^\d{4}$/.test(last4)) { setError("The last 4 digits of the bank account are four numbers. Leave the box empty if you'd rather not say."); return; }
    setBusy(true);
    try {
      await acctPost("/setup", {
        timeZone,
        fiscalYearStartMonth: month,
        currency: "USD",
        checking: { name: bankName.trim() || "Checking", last4: last4 || null },
        funds: funds.data!.map((f) => ({ givingFundId: f.id, kind: kinds[f.id] ?? "unrestricted" }))
      });
      onDone();
    } catch (e) { setError((e as Error).message); setBusy(false); }
  };

  return (
    <>
      <PageTop title="Switch on accounting" sub="Three questions, about two minutes. Nothing is posted until you say what the church had on its start day." />
      <div className="fhg-body">
        {resume && <div className="fhg-note warn" role="status" style={{ marginTop: 0, marginBottom: 16 }}>Switching on didn't finish last time. Nothing was lost: check the answers below and save again.</div>}
        <div className="fhg-cols">
          <div className="fhg-stack">
            <section className="fhg-card">
              <div className="fhg-fields">
                <Field label="Time zone">
                  <select disabled={!!resume} value={timeZone} onChange={(e) => { zonePicked.current = true; setTimeZone(e.target.value); }}>{timeZones(timeZone).map((z) => <option key={z} value={z}>{z.replace(/_/g, " ")}</option>)}</select>
                </Field>
                <Field label="Budget year starts in">
                  <select disabled={!!resume} value={month} onChange={(e) => setMonth(Number(e.target.value))}>{MONTHS.map((m, i) => <option key={m} value={i + 1}>{m}</option>)}</select>
                </Field>
                <Field label="Currency"><input value="US dollars" readOnly /></Field>
              </div>
              <div className="fhg-fields" style={{ marginTop: 16 }}>
                <Field label="Main checking account"><input value={bankName} onChange={(e) => setBankName(e.target.value)} placeholder="Midland checking" maxLength={80} /></Field>
                <Field label="Last 4 digits (optional)"><input value={last4} onChange={(e) => setLast4(e.target.value.replace(/\D/g, "").slice(0, 4))} inputMode="numeric" placeholder="6610" /></Field>
              </div>
            </section>

            <section className="fhg-card">
              <div className="fhg-head"><h2 className="fhg-h2">Your giving funds</h2><span className="fhg-muted fhg-small">{funds.data.length} {funds.data.length === 1 ? "fund" : "funds"}</span></div>
              {funds.data.length === 0
                ? <p className="fhg-muted">No giving funds yet. That's fine: the books start with one General fund, and you can add more later.</p>
                : (
                  <table className="fhg-table">
                    <thead><tr><th>Giving fund</th><th>In the books</th><th className="r">Kept apart?</th></tr></thead>
                    <tbody>
                      {funds.data.map((f) => (
                        <tr key={f.id}>
                          <td className="strong">{f.name}</td>
                          <td>
                            <select className="fhg-input tight" aria-label={`How ${f.name} goes into the books`} value={kinds[f.id] ?? "unrestricted"} onChange={(e) => setKind(f.id, e.target.value as Kind)}>
                              <option value="general">Main fund: the church decides</option>
                              <option value="unrestricted">Own fund: the church decides</option>
                              <option value="restricted">Own fund: donors decide (restricted)</option>
                            </select>
                          </td>
                          <td className="r">{kinds[f.id] === "restricted" ? <Badge tone="accent">Restricted</Badge> : <Badge>Free to use</Badge>}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              <p className="fhg-small" style={{ marginTop: 12, color: "var(--fhg-text-brand)", fontWeight: 600 }}>Money given for a stated purpose is restricted: the books keep it apart and stop it being spent on anything else.</p>
            </section>
          </div>

          <aside className="fhg-stack">
            <section className="fhg-card">
              <h2 className="fhg-h2" style={{ marginBottom: 8 }}>What happens next</h2>
              <div className="fhg-kv"><span className="fhg-muted">1.  You choose the start day</span><b>once</b></div>
              <div className="fhg-kv"><span className="fhg-muted">2.  Gifts from that day on</span><b>post by fund</b></div>
              <div className="fhg-kv"><span className="fhg-muted">3.  Import the bank file each month</span><b>5 min</b></div>
              <div className="fhg-kv total"><span>Cost</span><b>Free</b></div>
              <div className="fhg-note ok">✓  You can change fund names and add funds later. How a fund is restricted locks once money is in it.</div>
            </section>
            <button className="fhg-btn primary wide" onClick={save} disabled={busy || !mayClose}>{busy ? "Switching on…" : "Switch on accounting"}</button>
            {!mayClose && <p className="fhg-small fhg-muted">Your role can look at the books but can't switch them on. Ask a church admin.</p>}
            <ErrorNote error={error} />
            <p className="fhg-small fhg-muted">Only people whose role includes Accounting can see the books. Church admins have it by default.</p>
          </aside>
        </div>
      </div>
    </>
  );
};

/** Step two, asked once: the day the books begin, and what the church had the day before. */
const StartStep: React.FC<{ status: Status; onDone: () => void }> = ({ status, onDone }) => {
  const chart = useLoad(() => acctGet<Chart>("/chart"));
  const today = status.today ?? new Date().toISOString().slice(0, 10);
  const [startDate, setStartDate] = React.useState(firstOfMonth(today));
  const [mode, setMode] = React.useState<"zero" | "balances">("zero");
  const [amounts, setAmounts] = React.useState<Record<string, string>>({});
  const [error, setError] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);
  const mayClose = access().close;

  if (chart.error) return <div className="fhg-body"><ErrorNote error={chart.error} /></div>;
  if (!chart.data) return <Loading />;

  const checking = chart.data.accounts.find((a) => a.code === "1000");
  const funds = chart.data.funds.filter((f) => f.active);
  const dateOk = /^\d{4}-\d{2}-\d{2}$/.test(startDate) && !Number.isNaN(new Date(`${startDate}T00:00:00Z`).getTime());
  const dayBefore = (() => { if (!dateOk) return ""; const d = new Date(`${startDate}T00:00:00Z`); d.setUTCDate(d.getUTCDate() - 1); return d.toISOString().slice(0, 10); })();
  const parsed = funds.map((f) => ({ fund: f, text: (amounts[f.id] ?? "").trim(), cents: parseMoney(amounts[f.id] ?? "") }));
  const total = parsed.reduce((sum, p) => sum + (p.cents ?? 0), 0);

  const save = async () => {
    setError(null);
    if (!dateOk) { setError("Choose the day the books start."); return; }
    if (startDate > today) { setError("The books can't start on a day that hasn't come yet. Check the year."); return; }
    let body: Record<string, unknown> = { startDate };
    if (mode === "balances") {
      const bad = parsed.find((p) => p.text && (p.cents === null || p.cents < 0));
      if (bad) { setError(`The amount for ${bad.fund.name} isn't a dollar amount. Type it like 1,640.00.`); return; }
      const balances = parsed.filter((p) => p.cents).map((p) => ({ accountId: checking!.id, fundId: p.fund.id, amountCents: p.cents }));
      if (!balances.length) { setError("Type what was in the bank for at least one fund, or choose \"We're starting fresh\"."); return; }
      body = { cutoverDate: dayBefore, balances };
    }
    setBusy(true);
    try { await acctPost("/start", body); onDone(); } catch (e) { setError((e as Error).message); setBusy(false); }
  };

  return (
    <>
      <PageTop title="When do the books start?" sub="Accounting is on. One last question, asked once: the first day these books cover. Gifts from that day on are posted to their funds; anything earlier stays in your old records." />
      <div className="fhg-body">
        <div className="fhg-cols">
          <div className="fhg-stack">
            <section className="fhg-card">
              <div className="fhg-fields">
                <Field label="First day in these books"><input type="date" value={startDate} max={today} onChange={(e) => setStartDate(e.target.value)} /></Field>
                <Field label="What did the church have the day before?">
                  <select value={mode} onChange={(e) => setMode(e.target.value as "zero" | "balances")}>
                    <option value="zero">We're starting fresh: begin at zero</option>
                    <option value="balances">I'll enter what was in the bank</option>
                  </select>
                </Field>
              </div>
            </section>
            {mode === "balances" && (
              <section className="fhg-card">
                <div className="fhg-head"><h2 className="fhg-h2">In {checking?.name ?? "checking"} at the end of {dayBefore ? longDate(dayBefore) : "the day before"}</h2></div>
                <p className="fhg-muted fhg-small" style={{ marginBottom: 12 }}>Split the bank balance by whose money it was. Use your old records or last report. Leave a fund empty if it had nothing.</p>
                <table className="fhg-table">
                  <thead><tr><th>Fund</th><th className="r">Amount</th></tr></thead>
                  <tbody>
                    {funds.map((f) => (
                      <tr key={f.id}>
                        <td className="strong">{f.name} {f.restriction === "with_donor" && <Badge tone="accent">Restricted</Badge>}</td>
                        <td className="r" style={{ width: 200 }}><input className="fhg-input amount tight" aria-label={`Amount for ${f.name}`} inputMode="decimal" placeholder="0.00" value={amounts[f.id] ?? ""} onChange={(e) => setAmounts((a) => ({ ...a, [f.id]: e.target.value }))} /></td>
                      </tr>
                    ))}
                    <tr className="total"><td>Bank balance that day</td><td className="r fhg-num">{money(total)}</td></tr>
                  </tbody>
                </table>
              </section>
            )}
          </div>
          <aside className="fhg-stack">
            <section className="fhg-card">
              <h2 className="fhg-h2" style={{ marginBottom: 8 }}>Good to know</h2>
              <p className="fhg-muted">This can't be changed afterwards, so the first of a month is the easy choice. {dayBefore ? `The books are closed up to ${longDate(dayBefore)}; nothing can be dated earlier.` : "Nothing can be dated before the start day."}</p>
              <p className="fhg-muted" style={{ marginTop: 8 }}>Kept your books in ChurchTrac? <Link to="/accounting/import-books">Bring them in</Link>: the start day and every balance come from its reports.</p>
              {mode === "balances" && <p className="fhg-muted" style={{ marginTop: 8 }}>Checks written but not yet cashed, a second bank account or a loan? Tell us before you start: this screen only takes the one bank balance.</p>}
            </section>
            <button className="fhg-btn primary wide" onClick={save} disabled={busy || !mayClose || !dateOk}>{busy ? "Starting…" : dateOk ? `Start the books on ${longDate(startDate)}` : "Choose the start day"}</button>
            {!mayClose && <p className="fhg-small fhg-muted">Your role can look at the books but can't start them. Ask a church admin.</p>}
            <ErrorNote error={error} />
          </aside>
        </div>
      </div>
    </>
  );
};

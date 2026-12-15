import React from "react";
import { acctGet, acctPost, type Chart, type Home } from "./api";
import { access } from "./access";
import { Badge, ErrorNote, Field, Loading, Money, PageTop, useLoad } from "./ui";

// Figma: Treasurer / "Funds and accounts — desktop (1280)" (70:107).

export const FundsPage: React.FC = () => {
  const data = useLoad(async () => {
    const [chart, home] = await Promise.all([acctGet<Chart>("/chart"), acctGet<Home>("/home")]);
    return { chart, home };
  });
  const [name, setName] = React.useState("");
  const [kind, setKind] = React.useState<"without_donor" | "with_donor">("without_donor");
  const [purpose, setPurpose] = React.useState("");
  const [bankName, setBankName] = React.useState("");
  const [last4, setLast4] = React.useState("");
  const [renaming, setRenaming] = React.useState<{ id: string; name: string } | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [saved, setSaved] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);
  const may = access();

  if (data.error) return <div className="fhg-body"><ErrorNote error={data.error} /></div>;
  if (!data.data) return <Loading />;
  const { chart, home } = data.data;
  const general = home.settings.generalFundId;
  const balanceOf = new Map(home.funds.funds.map((f) => [f.fundId, Number(f.closingCents)]));
  const moneyOf = new Map(home.money.map((m) => [m.id, m.balanceCents]));
  const funds = [...chart.funds].sort((a, b) => Number(b.active) - Number(a.active) || (a.id === general ? -1 : b.id === general ? 1 : a.name.localeCompare(b.name)));

  const run = async (work: () => Promise<unknown>, done: string) => {
    setError(null);
    setSaved(null);
    setBusy(true);
    try {
      await work();
      setSaved(done);
      data.reload();
      setBusy(false);
      return true;
    } catch (e) { setError((e as Error).message); }
    setBusy(false);
    return false;
  };

  const addFund = async () => {
    const n = name.trim();
    if (!n) { setError("Give the fund a name."); return; }
    if (chart.funds.some((f) => f.name.toLowerCase() === n.toLowerCase())) { setError(`There is already a fund called ${n}.`); return; }
    if (kind === "with_donor" && !purpose.trim()) { setError("Say what the money was given for, so the next treasurer knows what it may be spent on."); return; }
    if (await run(() => acctPost("/funds", { name: n, restriction: kind, restrictionNote: kind === "with_donor" ? purpose.trim() : null }), `${n} added.`)) { setName(""); setPurpose(""); setKind("without_donor"); }
  };

  const addBank = async () => {
    const n = bankName.trim();
    if (!n) { setError("Give the account a name, like Savings."); return; }
    if (last4.trim() && !/^\d{4}$/.test(last4.trim())) { setError("The last 4 digits are four numbers, like 4471. Leave it empty if you'd rather not."); return; }
    if (await run(() => acctPost("/bank/accounts/new", { name: n, last4: last4.trim() || null }), `${n} added. It starts at $0.00.`)) { setBankName(""); setLast4(""); }
  };

  const rename = async () => {
    if (!renaming) return;
    const n = renaming.name.trim();
    if (!n) { setError("Give the fund a name."); return; }
    if (await run(() => acctPost(`/funds/${renaming.id}`, { name: n }), "Renamed.")) setRenaming(null);
  };

  return (
    <>
      <PageTop title="Funds and accounts" back={{ to: "/accounting", label: "Overview" }} sub="The funds the church keeps its money in, and the bank accounts that hold it." />
      <div className="fhg-body">
        {saved && <div className="fhg-note ok" role="status" style={{ marginTop: 0 }}>✓  {saved}</div>}
        <ErrorNote error={error} />
        <div className="fhg-fields" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(320px, 1fr))", alignItems: "start", gap: 24 }}>
          <div className="fhg-stack">
            <section className="fhg-card">
              <h2 className="fhg-h2" style={{ marginBottom: 8 }}>Funds</h2>
              <div className="fhg-scroll" tabIndex={0} role="region" aria-label="Funds table">
                <table className="fhg-table">
                  <tbody>
                    {funds.map((f) => {
                      const on = !!Number(f.active);
                      const holds = balanceOf.get(f.id) ?? 0;
                      return (
                        <tr key={f.id}>
                          <td className="strong" style={on ? undefined : { color: "var(--fhg-text-secondary)" }}>
                            {renaming?.id === f.id
                              ? <input className="fhg-input tight" aria-label={`New name for ${f.name}`} maxLength={100} value={renaming.name} onChange={(e) => setRenaming({ id: f.id, name: e.target.value })} />
                              : f.name}
                          </td>
                          <td>{!on ? <Badge>No longer used</Badge> : f.restriction === "with_donor" ? <Badge tone="accent">Given for one purpose</Badge> : <Badge>Free to use</Badge>}</td>
                          <td className="r"><Money cents={holds} /></td>
                          <td className="r">
                            {may.edit && renaming?.id === f.id && (
                              <>
                                <button className="fhg-link small" disabled={busy} onClick={rename}>Save</button>{" · "}
                                <button className="fhg-link small" onClick={() => setRenaming(null)}>Cancel</button>
                              </>
                            )}
                            {may.edit && renaming?.id !== f.id && on && (
                              <>
                                <button className="fhg-link small" onClick={() => { setError(null); setRenaming({ id: f.id, name: f.name }); }}>Rename</button>
                                {f.id !== general && (
                                  <>{" · "}<button className="fhg-link small" disabled={busy} aria-label={`Stop using ${f.name}`} onClick={() => (holds !== 0
                                    ? setError(`${f.name} still holds money. Move or spend it first, then stop using the fund.`)
                                    : run(() => acctPost(`/funds/${f.id}`, { active: false }), `${f.name} is no longer used. Its history stays.`))}>Stop using</button></>
                                )}
                              </>
                            )}
                            {may.edit && !on && <button className="fhg-link small" disabled={busy} aria-label={`Use ${f.name} again`} onClick={() => run(() => acctPost(`/funds/${f.id}`, { active: true }), `${f.name} is in use again.`)}>Use again</button>}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </section>

            {may.edit && (
              <section className="fhg-card">
                <h2 className="fhg-h2" style={{ marginBottom: 8 }}>Add a fund</h2>
                <div className="fhg-fields" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))" }}>
                  <Field label="Fund name"><input value={name} maxLength={100} onChange={(e) => setName(e.target.value)} /></Field>
                  <Field label="What kind of money">
                    <select value={kind} onChange={(e) => setKind(e.target.value as "with_donor")}>
                      <option value="without_donor">Free to use</option>
                      <option value="with_donor">Given for one purpose</option>
                    </select>
                  </Field>
                </div>
                {kind === "with_donor" && (
                  <div className="fhg-fields" style={{ marginTop: 16, gridTemplateColumns: "1fr" }}>
                    <Field label="What it was given for"><input value={purpose} maxLength={500} onChange={(e) => setPurpose(e.target.value)} /></Field>
                  </div>
                )}
                <div className="fhg-note warn">Once a fund has money in it, its kind can't be changed. Pick "Given for one purpose" only when donors gave it for that purpose.</div>
                <p style={{ marginTop: 16 }}><button className="fhg-btn primary" disabled={busy} onClick={addFund}>Add fund</button></p>
              </section>
            )}
          </div>

          <div className="fhg-stack">
            <section className="fhg-card">
              <h2 className="fhg-h2" style={{ marginBottom: 8 }}>Bank accounts</h2>
              {chart.bankAccounts.map((b) => (
                <div className="fhg-kv" key={b.id}>
                  <span className="strong">{b.name}{b.last4 ? ` ••${b.last4}` : ""}</span>
                  <b><Money cents={moneyOf.get(b.accountId) ?? 0} /></b>
                </div>
              ))}
            </section>
            {may.edit && (
              <section className="fhg-card">
                <h2 className="fhg-h2" style={{ marginBottom: 8 }}>Add a bank account</h2>
                <div className="fhg-fields" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(160px, 1fr))" }}>
                  <Field label="Account name"><input value={bankName} maxLength={100} onChange={(e) => setBankName(e.target.value)} /></Field>
                  <Field label="Last 4 digits (optional)"><input value={last4} maxLength={4} inputMode="numeric" onChange={(e) => setLast4(e.target.value)} /></Field>
                </div>
                <p className="fhg-small fhg-muted" style={{ marginTop: 8 }}>It starts at $0.00. Use Move money to put money into it.</p>
                <p style={{ marginTop: 16 }}><button className="fhg-btn primary" disabled={busy} onClick={addBank}>Add account</button></p>
              </section>
            )}
          </div>
        </div>
      </div>
    </>
  );
};

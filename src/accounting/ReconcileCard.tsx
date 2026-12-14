import React from "react";
import { acctGet, acctPost, type BankItem } from "./api";
import { endOfMonth, endOfMonthBefore, longDate, money, parseMoney, shortDate } from "./format";
import { ErrorNote, Field, Money, useLoad } from "./ui";

// Checking the books against the bank's own statement: the proof, once a month, that nothing is
// missing. Lines already matched to the bank file are counted for you, so it usually agrees at once.

interface Rec {
  reconciliation: { id: string; statementEndDate: string; status: string };
  startingCents: number; clearedCents: number; statementEndCents: number; differenceCents: number;
  outstanding: BankItem[];
}
interface RecState { last: { statementEndDate: string; statementEndCents: number } | null; open: Rec | null }

export const ReconcileCard: React.FC<{ bankAccountId: string; today: string; mayEdit: boolean; version: number }> = ({ bankAccountId, today, mayEdit, version }) => {
  const state = useLoad(() => acctGet<RecState>(`/bank/accounts/${bankAccountId}/reconciliation`), [bankAccountId, version]);
  const [date, setDate] = React.useState("");
  const [balance, setBalance] = React.useState("");
  const [error, setError] = React.useState<string | null>(null);
  const [done, setDone] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);

  const last = state.data?.last ?? null;
  const open = state.data?.open ?? null;
  // The next statement is the month after the last one checked; the first is last month's.
  const suggested = last ? endOfMonth(nextDay(last.statementEndDate)) : endOfMonthBefore(today);
  React.useEffect(() => { setDate(suggested <= today ? suggested : ""); }, [suggested, today]);

  const run = async (work: () => Promise<unknown>) => {
    setBusy(true);
    setError(null);
    try { await work(); state.reload(); } catch (e) { setError((e as Error).message); }
    setBusy(false);
  };
  const finish = async (id: string, endDate: string) => {
    await acctPost(`/bank/reconciliations/${id}/finish`);
    setDone(`The books agree with the statement through ${longDate(endDate)}.`);
    setBalance("");
  };
  const check = () => {
    setDone(null);
    const cents = parseMoney(balance);
    if (cents === null) { setError("Type the ending balance from the statement, like 11,568.60."); return; }
    if (!date) { setError("Choose the statement's end date."); return; }
    return run(async () => {
      const r = await acctPost<Rec>(`/bank/accounts/${bankAccountId}/reconciliation`, { statementEndDate: date, statementEndCents: cents });
      if (r.differenceCents === 0) await finish(r.reconciliation.id, r.reconciliation.statementEndDate);
    });
  };

  if (state.error) return <section className="fhg-card"><ErrorNote error={state.error} /></section>;
  if (!state.data) return null;
  const off = open ? Math.abs(open.differenceCents) : 0;

  return (
    <section className="fhg-card">
      <div className="fhg-head">
        <h2 className="fhg-h2">Check against the bank statement</h2>
        <span className="fhg-muted fhg-small">{last ? `Agrees through ${longDate(last.statementEndDate)}` : "Not checked yet"}</span>
      </div>
      {done && <div className="fhg-note ok" role="status" style={{ marginTop: 0, marginBottom: 12 }}>✓  {done}</div>}

      {!open && (
        <>
          <p className="fhg-muted fhg-small" style={{ marginBottom: 12 }}>Once the month's bank file is in and every line is dealt with, type the ending balance printed on the statement. If the books agree, the month is proven.</p>
          <div className="fhg-fields">
            <Field label="Statement end date"><input type="date" value={date} max={today} onChange={(e) => setDate(e.target.value)} /></Field>
            <Field label="Ending balance on the statement"><input className="fhg-input amount" inputMode="decimal" placeholder="0.00" value={balance} onChange={(e) => setBalance(e.target.value)} /></Field>
            <div style={{ display: "flex", alignItems: "flex-end" }}><button className="fhg-btn" disabled={busy || !mayEdit} onClick={check}>{busy ? "Checking…" : "Check"}</button></div>
          </div>
        </>
      )}

      {open && (
        <>
          <div className="fhg-kv"><span className="fhg-muted">Statement balance on {longDate(open.reconciliation.statementEndDate)}</span><b>{money(open.statementEndCents)}</b></div>
          <div className="fhg-kv"><span className="fhg-muted">What the books say cleared the bank</span><b>{money(open.startingCents + open.clearedCents)}</b></div>
          {open.differenceCents === 0
            ? <div className="fhg-note ok">✓  They agree.</div>
            : <div className="fhg-note warn" role="alert">Off by {money(off)}: the statement shows {open.differenceCents > 0 ? "more" : "less"} than the books. Usually a line missing from the bank file, a line you ignored, or a typo in the balance.</div>}
          {open.outstanding.length > 0 && (
            <>
              <p className="fhg-muted fhg-small" style={{ marginTop: 16 }}>In the books but not matched to a bank line. Tick any that do appear on this statement:</p>
              {open.outstanding.map((i) => (
                <label className="fhg-row" key={i.entryId ?? i.cutoverItemId} style={{ gridTemplateColumns: "28px 64px minmax(0,1fr) auto", cursor: "pointer" }}>
                  <input
                    type="checkbox" className="fhg-check" disabled={busy || !mayEdit} checked={false}
                    onChange={() => run(() => acctPost(`/bank/reconciliations/${open.reconciliation.id}/tick`, { items: [i.entryId ? { entryId: i.entryId } : { cutoverItemId: i.cutoverItemId }], cleared: true }))}
                  />
                  <span className="when">{shortDate(i.date)}</span>
                  <span className="what"><strong>{i.memo || "Entry"}</strong><span>{i.checkNumber ? `Check #${i.checkNumber}` : ""}</span></span>
                  <span className="amt"><Money cents={i.amountCents} sign /></span>
                </label>
              ))}
            </>
          )}
          <div className="fhg-actions" style={{ marginTop: 16 }}>
            <button className="fhg-btn small primary" disabled={busy || !mayEdit || open.differenceCents !== 0} onClick={() => run(() => finish(open.reconciliation.id, open.reconciliation.statementEndDate))}>Finish</button>
            <button className="fhg-link small" disabled={busy || !mayEdit} onClick={() => run(() => acctPost(`/bank/reconciliations/${open.reconciliation.id}/abandon`))}>Start over</button>
          </div>
        </>
      )}
      <ErrorNote error={error} />
    </section>
  );
};

function nextDay(iso: string): string {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
}

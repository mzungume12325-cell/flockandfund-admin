import React from "react";
import { acctGet, acctPost, type Chart, type Home, type Status } from "./api";
import { longDate, money, newId, parseMoney, shortDate } from "./format";
import { access } from "./access";
import { ErrorNote, Field, Loading, Money, PageTop, useLoad } from "./ui";

// Figma: Treasurer / "Move money — desktop (1280)" (69:107).

interface Moved { id: string; movedOn: string; amountCents: number; reason: string; fromAccount: string; toAccount: string; fromFund: string; toFund: string }

export const TransferPage: React.FC = () => {
  const data = useLoad(async () => {
    const [status, chart, home, moved] = await Promise.all([acctGet<Status>("/status"), acctGet<Chart>("/chart"), acctGet<Home>("/home"), acctGet<Moved[]>("/transfers")]);
    return { status, chart, home, moved };
  });
  // One id for this move, made once: a double click or a retry moves the money once.
  const [moveId, setMoveId] = React.useState(newId);
  const [date, setDate] = React.useState("");
  const [amount, setAmount] = React.useState("");
  const [fromFund, setFromFund] = React.useState("");
  const [toFund, setToFund] = React.useState("");
  const [fromAccount, setFromAccount] = React.useState("");
  const [toAccount, setToAccount] = React.useState("");
  const [reason, setReason] = React.useState("");
  const [error, setError] = React.useState<string | null>(null);
  const [saved, setSaved] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);
  const may = access();

  React.useEffect(() => {
    if (!data.data) return;
    const d = data.data;
    const general = d.status.settings?.generalFundId ?? "";
    const bank = d.chart.bankAccounts[0]?.accountId ?? "";
    setDate((x) => x || d.status.today || "");
    setFromFund((x) => x || general);
    setToFund((x) => x || general);
    setFromAccount((x) => x || bank);
    setToAccount((x) => x || bank);
  }, [data.data]);

  if (data.error) return <div className="fhg-body"><ErrorNote error={data.error} /></div>;
  if (!data.data) return <Loading />;
  const { chart, home, moved, status } = data.data;
  const funds = chart.funds.filter((f) => f.active);
  // Money can sit in a bank, cash, savings or credit card account; deposits and Stripe have their own forms.
  const places = chart.accounts.filter((a) => a.active && !a.systemRole && (a.type === "asset" || a.type === "liability"));
  const fundOf = new Map(chart.funds.map((f) => [f.id, f]));
  const balanceOf = new Map(home.funds.funds.map((f) => [f.fundId, Number(f.closingCents)]));
  const cents = parseMoney(amount);
  const betweenFunds = fromFund !== toFund;
  const restricted = [fromFund, toFund].map((id) => fundOf.get(id)).filter((f) => f?.restriction === "with_donor");
  const blocked = betweenFunds && restricted.length > 0;

  const save = async () => {
    setError(null);
    setSaved(null);
    if (cents === null || cents <= 0) { setError("Type the amount to move, like 500.00."); return; }
    if (!betweenFunds && fromAccount === toAccount) { setError("Choose a different fund or a different account on one side: this would move money to where it already is."); return; }
    if (blocked) { setError(`${restricted[0]!.name} holds money given for one purpose, so it can't be moved to or from another fund.`); return; }
    if (!reason.trim()) { setError("Say in a few words why the money is being moved."); return; }
    setBusy(true);
    try {
      const r = await acctPost<{ entryNumber: number }>("/transfers", { id: moveId, movedOn: date, fromAccountId: fromAccount, fromFundId: fromFund, toAccountId: toAccount, toFundId: toFund, amountCents: cents, reason: reason.trim() });
      setSaved(`${money(cents)} moved on ${longDate(date)} (entry no. ${r.entryNumber}).`);
      setAmount("");
      setReason("");
      setMoveId(newId());
      data.reload();
    } catch (e) { setError((e as Error).message); }
    setBusy(false);
  };

  const pick = (label: string, value: string, set: (v: string) => void, options: { id: string; name: string }[]) => (
    <Field label={label}>
      <select value={value} onChange={(e) => set(e.target.value)}>
        {options.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
      </select>
    </Field>
  );

  return (
    <>
      <PageTop title="Move money" back={{ to: "/accounting", label: "Overview" }} sub="Move money from one fund to another, or from one bank account to another. Nothing is earned or spent; it only changes where the money sits." />
      <div className="fhg-body">
        {saved && <div className="fhg-note ok" role="status" style={{ marginTop: 0 }}>✓  {saved}</div>}
        <div className="fhg-cols">
          <div className="fhg-stack">
            <section className="fhg-card">
              <div className="fhg-fields">
                <Field label="Date"><input type="date" value={date} max={status.today ?? undefined} onChange={(e) => setDate(e.target.value)} /></Field>
                <Field label="Amount"><input inputMode="decimal" placeholder="0.00" value={amount} onChange={(e) => setAmount(e.target.value)} /></Field>
              </div>
              <div className="fhg-fields" style={{ marginTop: 16 }}>
                {pick("From fund", fromFund, setFromFund, funds)}
                {pick("To fund", toFund, setToFund, funds)}
              </div>
              <div className="fhg-fields" style={{ marginTop: 16 }}>
                {pick("From account", fromAccount, setFromAccount, places)}
                {pick("To account", toAccount, setToAccount, places)}
              </div>
              <div className="fhg-fields" style={{ marginTop: 16, gridTemplateColumns: "1fr" }}>
                <Field label="Why"><input value={reason} maxLength={500} onChange={(e) => setReason(e.target.value)} /></Field>
              </div>
              {blocked && <div className="fhg-note warn">{restricted[0]!.name} holds money given for one purpose, so it can't be moved to or from another fund.</div>}
            </section>

            <section className="fhg-card">
              <h2 className="fhg-h2" style={{ marginBottom: 8 }}>Recent moves</h2>
              {moved.length === 0 && <p className="fhg-muted">Nothing moved yet.</p>}
              {moved.length > 0 && (
                <div className="fhg-scroll" tabIndex={0} role="region" aria-label="Recent moves">
                  <table className="fhg-table">
                    <thead><tr><th>Date</th><th>From and to</th><th>Why</th><th className="r">Amount</th></tr></thead>
                    <tbody>
                      {moved.map((m) => (
                        <tr key={m.id}>
                          <td className="fhg-muted">{shortDate(String(m.movedOn).slice(0, 10))}</td>
                          <td className="strong">{m.fromFund !== m.toFund ? `${m.fromFund} → ${m.toFund}` : `${m.fromAccount} → ${m.toAccount}`}</td>
                          <td className="fhg-muted">{m.reason}</td>
                          <td className="r strong"><Money cents={Number(m.amountCents)} /></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          </div>

          <aside className="fhg-stack">
            <section className="fhg-card">
              <h2 className="fhg-h2" style={{ marginBottom: 8 }}>After this move</h2>
              {!betweenFunds && <p className="fhg-muted">The funds stay the same; only the account the money sits in changes.</p>}
              {betweenFunds && [[fromFund, -1], [toFund, 1]].map(([id, sign]) => {
                const now = balanceOf.get(id as string) ?? 0;
                return (
                  <div className="fhg-kv" key={id as string}>
                    <span className="fhg-muted">{fundOf.get(id as string)?.name ?? "Fund"}</span>
                    <b>{money(now + (sign as number) * (cents && cents > 0 ? cents : 0))}</b>
                  </div>
                );
              })}
            </section>
            <button className="fhg-btn primary wide" onClick={save} disabled={busy || !may.edit}>{busy ? "Moving…" : "Move money"}</button>
            {!may.edit && <p className="fhg-small fhg-muted">Your role can look at the books but can't move money.</p>}
            <ErrorNote error={error} />
            <p className="fhg-small fhg-muted">A move is never edited. To fix one, move the money back.</p>
          </aside>
        </div>
      </div>
    </>
  );
};

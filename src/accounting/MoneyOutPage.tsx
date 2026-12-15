import React from "react";
import { acctGet, acctPost, type Chart, type Home, type Status } from "./api";
import { longDate, money, newId, parseMoney, shortDate } from "./format";
import { access } from "./access";
import { ErrorNote, Field, FundBadge, Loading, Money, PageTop, useLoad } from "./ui";
import { FillButton, SmartTip, usePhotoFill } from "./smart/SmartUI";
import { BillFromPhoto } from "./smart/BillFromPhoto";
import { KeptPhotoLink } from "./smart/KeptPhoto";
import { fromPhoto, type Reading } from "./smart/smartForm";
import type { ReadyPhoto } from "./smart/photo";

// Figma: Treasurer / "Pay a bill — desktop (1280)" (67:107).

interface Line { key: string; accountId: string; fundId: string; amount: string; memo: string }
interface Paid { id: string; paidOn: string; totalCents: number; method: string; checkNumber: string | null; memo: string | null; voidEntryId: string | null; voidReason: string | null; payeeName: string | null; accountName: string }

const METHODS: [string, string][] = [["check", "Check"], ["card", "Card"], ["ach", "Bank transfer"], ["cash", "Cash"], ["other", "Something else"]];
const how = (p: Paid) => (p.method === "check" ? `Check #${p.checkNumber ?? ""}` : METHODS.find((m) => m[0] === p.method)?.[1] ?? p.method);

export const MoneyOutPage: React.FC = () => {
  const data = useLoad(async () => {
    const [status, chart, home, paid] = await Promise.all([acctGet<Status>("/status"), acctGet<Chart>("/chart"), acctGet<Home>("/home"), acctGet<Paid[]>("/money-out")]);
    return { status, chart, home, paid };
  });
  // One id for this payment, made once: a double click or a retry pays it once.
  const [payId, setPayId] = React.useState(newId);
  const [date, setDate] = React.useState("");
  const [fromId, setFromId] = React.useState("");
  const [method, setMethod] = React.useState("check");
  const [checkNumber, setCheckNumber] = React.useState("");
  const [payee, setPayee] = React.useState("");
  const [note, setNote] = React.useState("");
  const blank = (fundId = ""): Line => ({ key: newId(), accountId: "", fundId, amount: "", memo: "" });
  const [lines, setLines] = React.useState<Line[]>([]);
  const [error, setError] = React.useState<string | null>(null);
  const [saved, setSaved] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);
  const [undoing, setUndoing] = React.useState<{ id: string; reason: string } | null>(null);
  const may = access();
  // Smart plan: a payment filled from a photo of the bill, shown in place of this form until saved or started over.
  const [photoForm, setPhotoForm] = React.useState<{ reading: Reading; photo: ReadyPhoto } | null>(null);
  const fill = usePhotoFill("bill", (reading, photo) => { setSaved(null); setPhotoForm({ reading, photo }); });

  React.useEffect(() => {
    if (!data.data) return;
    const d = data.data;
    setDate((x) => x || d.status.today || "");
    setFromId((x) => x || d.chart.bankAccounts[0]?.accountId || "");
    // "Start this bill" on Prepared for you opens this form with the usual payee, category, fund and amount filled in; nothing is saved until Save.
    const start = new URLSearchParams(window.location.search);
    const startPayee = start.get("payeeId") ? d.chart.payees.find((p) => p.id === start.get("payeeId"))?.name : start.get("payee");
    if (startPayee) setPayee((x) => x || startPayee.slice(0, 100));
    const startCents = Number(start.get("cents"));
    const startLine = (): Line => ({
      ...blank(d.chart.funds.some((f) => f.id === start.get("fundId") && f.active) ? start.get("fundId")! : d.status.settings?.generalFundId ?? ""),
      accountId: d.chart.accounts.some((a) => a.id === start.get("accountId") && a.active && a.type === "expense") ? start.get("accountId")! : "",
      amount: Number.isSafeInteger(startCents) && startCents > 0 ? (startCents / 100).toFixed(2) : ""
    });
    setLines((l) => (l.length ? l : [startPayee ? startLine() : blank(d.status.settings?.generalFundId ?? "")]));
  }, [data.data]);

  if (data.error) return <div className="fhg-body"><ErrorNote error={data.error} /></div>;
  if (!data.data) return <Loading />;
  const { chart, home, paid, status } = data.data;
  if (photoForm) {
    return (
      <BillFromPhoto reading={photoForm.reading} photo={photoForm.photo} chart={chart} generalFundId={status.settings?.generalFundId ?? ""} today={status.today ?? ""} canEdit={may.edit}
        onStartOver={() => setPhotoForm(null)} onSaved={(m) => { setPhotoForm(null); setSaved(m); setPayId(newId()); data.reload(); }} />
    );
  }
  const general = status.settings?.generalFundId ?? "";
  const fundOf = new Map(chart.funds.map((f) => [f.id, f]));
  const balanceOf = new Map(home.funds.funds.map((f) => [f.fundId, Number(f.closingCents)]));
  const expenseAccounts = chart.accounts.filter((a) => a.type === "expense" && a.active && !a.systemRole);
  const activeFunds = chart.funds.filter((f) => f.active);

  const parsed = lines.map((l) => ({ ...l, cents: parseMoney(l.amount) }));
  const filled = parsed.filter((l) => l.amount.trim() !== "");
  const byFund = new Map<string, number>();
  for (const l of filled) if (l.cents && l.cents > 0 && l.fundId) byFund.set(l.fundId, (byFund.get(l.fundId) ?? 0) + l.cents);
  const total = [...byFund.values()].reduce((a, b) => a + b, 0);
  const change = (i: number, patch: Partial<Line>) => setLines((list) => list.map((x, j) => (j === i ? { ...x, ...patch } : x)));

  const save = async () => {
    setError(null);
    setSaved(null);
    if (!filled.length) { setError("Type what was paid: at least one line with an amount."); return; }
    if (filled.some((l) => l.cents === null || l.cents <= 0)) { setError("One of the lines doesn't have a dollar amount. Type it like 25.00, or remove the line."); return; }
    if (filled.some((l) => !l.accountId)) { setError("Choose what each line was spent on."); return; }
    if (filled.some((l) => !l.fundId)) { setError("Choose the fund each line comes out of."); return; }
    if (method === "check" && !checkNumber.trim()) { setError("Type the check number, or choose another way it was paid."); return; }
    if (date > (status.today ?? date) && method !== "check") { setError("Only a check can be dated after today."); return; }
    setBusy(true);
    try {
      const name = payee.trim();
      let payeeId = name ? chart.payees.find((p) => p.name.toLowerCase() === name.toLowerCase())?.id ?? null : null;
      if (name && !payeeId) payeeId = (await acctPost<{ id: string }>("/payees", { name })).id;
      const r = await acctPost<{ totalCents: number; entryNumber: number; warnings: string[] }>("/money-out", {
        id: payId,
        paidOn: date,
        paidFromAccountId: fromId,
        method,
        checkNumber: method === "check" ? checkNumber.trim() : null,
        payeeId,
        memo: note.trim() || null,
        lines: filled.map((l) => ({ accountId: l.accountId, fundId: l.fundId, amountCents: l.cents, memo: l.memo.trim() || null }))
      });
      setSaved(`Payment of ${money(r.totalCents)}${name ? ` to ${name}` : ""} saved for ${longDate(date)} (entry no. ${r.entryNumber}).${r.warnings.length ? " " + r.warnings.join(" ") : ""}`);
      setLines([blank(general)]);
      setPayee("");
      setNote("");
      setCheckNumber("");
      setPayId(newId());
      data.reload();
    } catch (e) { setError((e as Error).message); }
    setBusy(false);
  };

  const undo = async () => {
    if (!undoing) return;
    setError(null);
    if (!undoing.reason.trim()) { setError("Say in a few words why this payment is being undone."); return; }
    setBusy(true);
    try {
      await acctPost(`/money-out/${undoing.id}/void`, { reason: undoing.reason.trim() });
      setSaved("Payment undone. Both the payment and its undo stay in the history.");
      setUndoing(null);
      data.reload();
    } catch (e) { setError((e as Error).message); }
    setBusy(false);
  };

  return (
    <>
      <PageTop title="Pay a bill" back={{ to: "/accounting", label: "Overview" }} sub="Write down what was paid, from which account, and which fund it comes out of. When the bank shows it, it matches by itself.">
        <FillButton fill={fill} disabled={!may.edit} />
      </PageTop>
      {fill.ui}
      <div className="fhg-body">
        {saved && <div className="fhg-note ok" role="status" style={{ marginTop: 0 }}>✓  {saved}</div>}
        <div className="fhg-cols">
          <div className="fhg-stack">
            <section className="fhg-card">
              <div className="fhg-fields">
                <Field label="Date"><input type="date" value={date} onChange={(e) => setDate(e.target.value)} /></Field>
                <Field label="Paid from">
                  <select value={fromId} onChange={(e) => setFromId(e.target.value)}>
                    {chart.bankAccounts.map((b) => <option key={b.id} value={b.accountId}>{b.name}{b.last4 ? ` ••${b.last4}` : ""}</option>)}
                  </select>
                </Field>
                <Field label="How">
                  <select value={method} onChange={(e) => setMethod(e.target.value)}>
                    {METHODS.map(([v, label]) => <option key={v} value={v}>{label}</option>)}
                  </select>
                </Field>
              </div>
              <div className="fhg-fields" style={{ marginTop: 16 }}>
                <Field label="Paid to">
                  <input list="fhg-payees" value={payee} maxLength={100} onChange={(e) => setPayee(e.target.value)} />
                </Field>
                {method === "check" && <Field label="Check number"><input value={checkNumber} maxLength={20} inputMode="numeric" onChange={(e) => setCheckNumber(e.target.value)} /></Field>}
                <Field label="Note (optional)"><input value={note} maxLength={200} onChange={(e) => setNote(e.target.value)} /></Field>
              </div>
              <datalist id="fhg-payees">{chart.payees.filter((p) => p.active).map((p) => <option key={p.id} value={p.name} />)}</datalist>
            </section>

            <section className="fhg-card">
              <div className="fhg-head"><h2 className="fhg-h2">What it was for</h2><span className="fhg-muted fhg-small">{filled.length} {filled.length === 1 ? "line" : "lines"}</span></div>
              <table className="fhg-table">
                <thead><tr><th>What for</th><th>Spent on</th><th>Fund</th><th className="r">Amount</th><th><span className="fhg-sr">Actions</span></th></tr></thead>
                <tbody>
                  {lines.map((l, i) => (
                    <tr key={l.key}>
                      <td><input className="fhg-input tight" aria-label="What for" value={l.memo} maxLength={200} onChange={(e) => change(i, { memo: e.target.value })} /></td>
                      <td>
                        <select className="fhg-input tight" aria-label="Spent on" value={l.accountId} onChange={(e) => change(i, { accountId: e.target.value })}>
                          <option value="">Choose…</option>
                          {expenseAccounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
                        </select>
                      </td>
                      <td>
                        <select className="fhg-input tight" aria-label="Fund" value={l.fundId} onChange={(e) => change(i, { fundId: e.target.value })}>
                          {activeFunds.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
                        </select>
                      </td>
                      <td className="r" style={{ width: 140 }}><input className="fhg-input amount tight" aria-label="Amount" inputMode="decimal" placeholder="0.00" value={l.amount} onChange={(e) => change(i, { amount: e.target.value })} /></td>
                      <td className="r">{lines.length > 1 && <button className="fhg-link small" onClick={() => setLines((list) => list.filter((_, j) => j !== i))}>Remove</button>}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <p style={{ marginTop: 16 }}>
                <button className="fhg-link" disabled={!may.edit} onClick={() => setLines((list) => [...list, blank(general)])}>+ Add a line</button>
                <span className="fhg-muted fhg-small">   when one bill comes out of more than one fund</span>
              </p>
            </section>

            <section className="fhg-card">
              <h2 className="fhg-h2" style={{ marginBottom: 8 }}>Recent payments</h2>
              {paid.length === 0 && <p className="fhg-muted">Nothing paid yet.</p>}
              {paid.length > 0 && (
                <table className="fhg-table">
                  <thead><tr><th>Date</th><th>Paid to</th><th>How</th><th className="r">Amount</th><th><span className="fhg-sr">Actions</span></th></tr></thead>
                  <tbody>
                    {paid.map((p) => (
                      <React.Fragment key={p.id}>
                        <tr>
                          <td className="fhg-muted">{shortDate(String(p.paidOn).slice(0, 10))}</td>
                          <td className="strong">{p.payeeName ?? p.memo ?? "No name"}{fromPhoto(p.memo) && <> <KeptPhotoLink source="payment" id={p.id} /></>}</td>
                          <td className="fhg-muted">{how(p)}</td>
                          <td className="r strong">{p.voidEntryId ? <s><Money cents={Number(p.totalCents)} /></s> : <Money cents={Number(p.totalCents)} />}</td>
                          <td className="r">
                            {p.voidEntryId
                              ? <span className="fhg-muted fhg-small" title={p.voidReason ?? undefined}>Undone</span>
                              : may.close && <button className="fhg-link small" disabled={busy} onClick={() => setUndoing({ id: p.id, reason: "" })}>Undo</button>}
                          </td>
                        </tr>
                        {undoing?.id === p.id && (
                          <tr>
                            <td colSpan={5}>
                              <div className="choices">
                                <input className="fhg-input tight" style={{ maxWidth: 360 }} aria-label="Why is it being undone?" placeholder="Why? (wrong amount, paid twice…)" maxLength={200} value={undoing.reason} onChange={(e) => setUndoing({ id: p.id, reason: e.target.value })} />
                                <button className="fhg-btn small" disabled={busy} onClick={undo}>Undo this payment</button>
                                <button className="fhg-link small" onClick={() => setUndoing(null)}>Cancel</button>
                              </div>
                            </td>
                          </tr>
                        )}
                      </React.Fragment>
                    ))}
                  </tbody>
                </table>
              )}
            </section>
          </div>

          <aside className="fhg-stack">
            <section className="fhg-card">
              <h2 className="fhg-h2" style={{ marginBottom: 8 }}>By fund</h2>
              {byFund.size === 0 && <p className="fhg-muted">Type an amount to see which funds pay for it.</p>}
              {[...byFund.entries()].map(([id, cents]) => {
                const f = fundOf.get(id);
                return (
                  <div className="fhg-kv" key={id}>
                    <span className="fhg-muted">{f ? <FundBadge name={f.name} restricted={f.restriction === "with_donor"} /> : "Fund"}</span>
                    <b>{money(cents)}</b>
                  </div>
                );
              })}
              <div className="fhg-kv total"><span>Total</span><b>{money(total)}</b></div>
              {[...byFund.entries()].map(([id, cents]) => {
                const f = fundOf.get(id);
                const left = (balanceOf.get(id) ?? 0) - cents;
                if (!f || (left >= 0 && f.restriction !== "with_donor")) return null;
                return (
                  <div className={"fhg-note " + (left < 0 ? "warn" : "ok")} key={id}>
                    {left < 0
                      ? `This takes ${f.name} ${money(Math.abs(left))} below zero. You can still save it, but the fund will show as overspent.`
                      : `After this, ${f.name} has ${money(left)} left. It can only be spent on what it was given for.`}
                  </div>
                );
              })}
            </section>
            <button className="fhg-btn primary wide" onClick={save} disabled={busy || !may.edit || !fromId}>{busy ? "Saving…" : "Save payment"}</button>
            {!may.edit && <p className="fhg-small fhg-muted">Your role can look at the books but can't record payments.</p>}
            <ErrorNote error={error} />
            <SmartTip fill={fill}>Got the bill or a receipt? Take a photo and we fill in who was paid, the amount and the lines. You check it and save.</SmartTip>
            <p className="fhg-small fhg-muted">A payment is never edited. To fix one, undo it and enter it again; both stay in the history.</p>
          </aside>
        </div>
      </div>
    </>
  );
};

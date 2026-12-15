import React from "react";
import RestartAltOutlined from "@mui/icons-material/RestartAltOutlined";
import { acctPost, type Chart } from "../api";
import { longDate, money, newId, parseMoney, shortDate } from "../format";
import { PageTop } from "../ui";
import { Sparkle, Tick, Alert } from "./icons";
import type { ReadyPhoto } from "./photo";
import { keepPhoto, photoOutcome } from "./smartApi";
import { photoCounts } from "./bookkeeper/keeper";
import { byFund, entryMemo, isOpenRed, mark, saveCheck, totalsCheck, type FormLine, type Mark, type Part, type Reading } from "./smartForm";
import { LineTick, PhotoPane, SmartBadge, SmartField } from "./SmartUI";

// Figma: "Pay a bill — filled from a photo" (146:2158). Payee, note and amount come from the bill;
// "Spent on" and Fund are suggested from the last time this church paid the same payee. The due date
// is shown in "On the bill" to help pay on time, and never saved.

const METHODS: [string, string][] = [["check", "Check"], ["card", "Card"], ["ach", "Bank transfer"], ["cash", "Cash"], ["other", "Something else"]];

interface BillLine extends FormLine { accountId: string; description: string; accountMark: Mark; fundMark: Mark }

interface Props {
  reading: Reading;
  photo: ReadyPhoto;
  chart: Chart;
  generalFundId: string;
  today: string;
  canEdit: boolean;
  onStartOver: () => void;
  onSaved: (message: string) => void;
}

export const BillFromPhoto: React.FC<Props> = ({ reading, photo, chart, generalFundId, today, canEdit, onStartOver, onSaved }) => {
  const expense = chart.accounts.filter((a) => a.type === "expense" && a.active && !a.systemRole);
  const activeFunds = chart.funds.filter((f) => f.active);
  const fundOf = new Map(chart.funds.map((f) => [f.id, f]));
  const last = reading.lastTime && expense.some((a) => a.id === reading.lastTime!.accountId) ? reading.lastTime : null;

  const [payId] = React.useState(newId);
  const [date, setDate] = React.useState(today);
  const [fromId, setFromId] = React.useState(chart.bankAccounts[0]?.accountId ?? "");
  const [method, setMethod] = React.useState("check");
  const [checkNumber, setCheckNumber] = React.useState("");
  const [payee, setPayee] = React.useState(last?.payeeName ?? reading.payee);
  const note0 = [reading.accountNumber && `Account ${reading.accountNumber}`, reading.servicePeriod && `service ${reading.servicePeriod}`].filter(Boolean).join(" · ");
  const [note, setNote] = React.useState(note0);
  const [edited, setEdited] = React.useState<Set<string>>(new Set());
  const [lines, setLines] = React.useState<BillLine[]>(() => (reading.lines.length ? reading.lines : [{ from: "", description: "", cents: reading.totalCents, unsure: [], box: null } as unknown as Reading["lines"][number]]).map((l) => ({
    key: newId(),
    from: l.description || l.from,
    description: l.description || l.from,
    ref: "",
    cash: false,
    fundId: last?.fundId ?? generalFundId,
    amount: l.cents === null ? "" : (l.cents / 100).toFixed(2),
    unsure: l.unsure.filter((p) => p !== "fund" && p !== "checkNumber"),
    edited: [],
    ticked: false,
    added: false,
    role: { type: "other", accountId: "" },
    candidates: [],
    box: l.box,
    accountId: last?.accountId ?? "",
    accountMark: last ? "suggested" : "plain",
    fundMark: last ? "suggested" : "plain"
  })));
  const [sheetWrong, setSheetWrong] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  const touch = (k: string) => setEdited((s) => new Set(s).add(k));
  const change = (key: string, patch: Partial<BillLine>, part?: Part) => setLines((list) => list.map((l) => (l.key === key ? { ...l, ...patch, edited: part && !l.edited.includes(part) ? [...l.edited, part] : l.edited } : l)));
  const amountDue = reading.totalCents === null ? "" : (reading.totalCents / 100).toFixed(2);
  const totals = totalsCheck(amountDue, lines);
  const base = saveCheck({ lines, totals, sheetWrong, funds: chart.funds });
  const missing = !payee.trim() ? "Type who was paid." : lines.some((l) => !l.accountId) ? "Choose what each line was spent on." : method === "check" && !checkNumber.trim() ? "Type the check number, or choose another way it was paid." : null;
  const check = !base.ok ? base : missing ? { ok: false, reason: missing } : base;
  const perFund = byFund(lines);
  const total = [...perFund.values()].reduce((a, b) => a + b, 0);
  const payeeMark: Mark = edited.has("payee") ? "checked" : !reading.payee ? "plain" : reading.payeeSure ? "read" : "check";

  const save = async () => {
    setError(null);
    if (!check.ok) { setError(check.reason); return; }
    if (date > today && method !== "check") { setError("Only a check can be dated after today."); return; }
    setBusy(true);
    try {
      const name = payee.trim();
      let payeeId = chart.payees.find((p) => p.name.toLowerCase() === name.toLowerCase())?.id ?? null;
      if (!payeeId) payeeId = (await acctPost<{ id: string }>("/payees", { name })).id;
      const memo = [note.trim(), entryMemo({ counters: [], totals, sheetWrong, what: "bill" })].filter(Boolean).join(" · ").slice(0, 500);
      const r = await acctPost<{ totalCents: number; entryNumber: number; warnings: string[] }>("/money-out", {
        id: payId,
        paidOn: date,
        paidFromAccountId: fromId,
        method,
        checkNumber: method === "check" ? checkNumber.trim() : null,
        payeeId,
        memo,
        lines: lines.map((l) => ({ accountId: l.accountId, fundId: l.fundId, amountCents: parseMoney(l.amount), memo: l.description.trim() || null }))
      });
      let kept = true;
      try { await keepPhoto("payment", payId, photo); } catch { kept = false; }
      void photoOutcome("bill", photoCounts([{ read: !!reading.payee, sure: reading.payeeSure, edited: edited.has("payee") }], lines.slice(0, Math.max(1, reading.lines.length)), 2));
      onSaved(`Payment of ${money(r.totalCents)} to ${name} saved for ${longDate(date)} (entry no. ${r.entryNumber}).${r.warnings.length ? " " + r.warnings.join(" ") : ""}${kept ? " The photo of the bill is kept with it." : " The photo couldn't be kept, but the payment is saved."}`);
    } catch (e) { setError((e as Error).message); }
    setBusy(false);
  };

  const boxes = lines.filter((l) => l.box && isOpenRed(l)).map((l) => ({ ...l.box!, red: true }));

  return (
    <>
      <PageTop title="Pay a bill" back={{ to: "/accounting", label: "Overview" }} sub="Filled from your photo of the bill. Check each field, then save the payment.">
        <div className="sp-top-actions"><SmartBadge /><button className="fhg-link" onClick={onStartOver}><RestartAltOutlined fontSize="small" style={{ verticalAlign: "-4px", marginRight: 4 }} />Start over</button></div>
      </PageTop>
      <div className="fhg-body">
        <div className="sp-banner" role="status" data-testid="sp-banner">
          <Sparkle size={18} />
          <div className="t">
            <strong>{last ? "Read from the bill and from what you did last time. Nothing is saved yet." : "Read from the bill. Nothing is saved yet."}</strong>
            <span className="n">{last
              ? `You have paid ${last.payeeName} ${last.times} ${last.times === 1 ? "time" : "times"}, so "Spent on" and "Fund" are your usual choices. Change them if this one is different.`
              : "Check each gold field against the bill, choose what it was spent on, then save."}</span>
          </div>
        </div>

        <div className="sp-cols">
          <div className="sp-left">
            <PhotoPane photo={photo} boxes={boxes} kept="Kept with this payment as part of the record" caption="Zoom in to compare the amounts." />
            <section className="fhg-card sp-onbill" aria-labelledby="sp-onbill" data-testid="sp-onbill">
              <h2 className="fhg-h2" id="sp-onbill" style={{ fontSize: 16, marginBottom: 6 }}>On the bill</h2>
              {reading.billDate && <div className="fhg-kv"><span className="fhg-muted">Bill date</span><b>{shortDate(reading.billDate)}, {reading.billDate.slice(0, 4)}</b></div>}
              {reading.dueDate && <div className="fhg-kv"><span className="fhg-muted">Due by</span><b>{shortDate(reading.dueDate)}, {reading.dueDate.slice(0, 4)}</b></div>}
              {reading.totalCents !== null && <div className="fhg-kv"><span className="fhg-muted">Amount due</span><b>{money(reading.totalCents)}</b></div>}
              {reading.accountNumber && <div className="fhg-kv"><span className="fhg-muted">Account</span><b>{reading.accountNumber}</b></div>}
              <p className="fhg-small fhg-muted" style={{ marginTop: 6 }}>The due date is here to help you pay on time. This page records the payment once it is made.</p>
            </section>
          </div>

          <div className="fhg-stack">
            <section className="fhg-card" aria-label="Payment details">
              <div className="sp-three" style={{ marginTop: 0 }}>
                <SmartField label="Date paid" mark="plain"><input type="date" value={date} onChange={(e) => setDate(e.target.value)} /></SmartField>
                <SmartField label="Paid from" mark="plain">
                  <select value={fromId} onChange={(e) => setFromId(e.target.value)}>{chart.bankAccounts.map((b) => <option key={b.id} value={b.accountId}>{b.name}{b.last4 ? ` ••${b.last4}` : ""}</option>)}</select>
                </SmartField>
                <SmartField label="How" mark="plain">
                  <select value={method} onChange={(e) => setMethod(e.target.value)}>{METHODS.map(([v, label]) => <option key={v} value={v}>{label}</option>)}</select>
                </SmartField>
              </div>
              <div className={method === "check" ? "sp-payto" : "sp-payto one"}>
                <SmartField label="Paid to" mark={payeeMark} testid="sp-payee" caption={payeeMark === "read" && last ? `From the bill · paid ${last.times} ${last.times === 1 ? "time" : "times"} before` : payeeMark === "read" ? "From the bill" : undefined}>
                  <input list="sp-payees" value={payee} maxLength={100} onChange={(e) => { setPayee(e.target.value); touch("payee"); }} />
                </SmartField>
                {method === "check" && <SmartField label="Check number" mark="plain"><input value={checkNumber} maxLength={20} inputMode="numeric" onChange={(e) => setCheckNumber(e.target.value)} data-testid="sp-checknum" /></SmartField>}
              </div>
              <datalist id="sp-payees">{chart.payees.filter((p) => p.active).map((p) => <option key={p.id} value={p.name} />)}</datalist>
              <div style={{ marginTop: 12 }}>
                <SmartField label="Note (optional)" mark={edited.has("note") ? "checked" : note0 ? "read" : "plain"} caption={note0 && !edited.has("note") ? "From the bill" : undefined}>
                  <input value={note} maxLength={200} onChange={(e) => { setNote(e.target.value); touch("note"); }} />
                </SmartField>
              </div>
            </section>

            <section className="fhg-card" aria-labelledby="sp-for">
              <div className="fhg-head"><h2 className="fhg-h2" id="sp-for">What it was for</h2><span className="fhg-muted fhg-small">{lines.length} {lines.length === 1 ? "line" : "lines"}</span></div>
              <div className={"sp-billline sp-lines-head fhg-label" + (lines.some((l) => isOpenRed(l) || l.ticked) ? " tick" : "")} aria-hidden="true"><span>What for</span><span>Spent on</span><span>Fund</span><span style={{ textAlign: "right" }}>Amount</span></div>
              {lines.map((l, i) => {
                const red = isOpenRed(l);
                const am = (p: Part) => mark(l, p);
                return (
                  <div key={l.key} className={"sp-billline" + (red || l.ticked ? " tick" : "")} data-testid="sp-line" data-red={red}>
                    <SmartField label={`What for, line ${i + 1}`} hideLabel mark={l.added ? "plain" : am("name")} tight caption={am("name") === "read" ? "From the bill" : undefined}>
                      <input value={l.description} maxLength={200} onChange={(e) => change(l.key, { description: e.target.value, from: e.target.value }, "name")} />
                    </SmartField>
                    <SmartField label={`Spent on, line ${i + 1}`} hideLabel mark={l.accountMark} tight testid="sp-spent">
                      <select value={l.accountId} onChange={(e) => change(l.key, { accountId: e.target.value, accountMark: "checked" })}>
                        <option value="">Choose…</option>
                        {expense.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
                      </select>
                    </SmartField>
                    <SmartField label={`Fund, line ${i + 1}`} hideLabel mark={l.fundMark} tight testid="sp-fund">
                      <select value={l.fundId} onChange={(e) => change(l.key, { fundId: e.target.value, fundMark: "checked" })}>{activeFunds.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}</select>
                    </SmartField>
                    <SmartField label={`Amount, line ${i + 1}`} hideLabel mark={l.added ? "plain" : am("amount")} tight caption={am("amount") === "read" ? "From the bill" : undefined}>
                      <input className="amount" inputMode="decimal" value={l.amount} onChange={(e) => change(l.key, { amount: e.target.value }, "amount")} />
                    </SmartField>
                    {(red || l.ticked) && <div><LineTick on={l.ticked} label={`Tick line ${i + 1}: it matches the bill`} onChange={(on) => change(l.key, { ticked: on })} /></div>}
                  </div>
                );
              })}
              <p style={{ marginTop: 8 }}>
                <button className="fhg-link" disabled={!canEdit} onClick={() => setLines((list) => [...list, { ...list[0], key: newId(), from: "", description: "", amount: "", unsure: [], edited: [], ticked: false, added: true, box: null, accountMark: "plain", fundMark: "plain" }])}>+ Split across funds</button>
              </p>
            </section>

            <section className="fhg-card" aria-label="Totals and save">
              {totals.state === "match" && <div className="sp-totals ok" data-testid="sp-totals" data-state="match"><Tick size={18} /><div><strong>Totals match</strong><span className="d">Bill says {money(totals.sheet)} · lines add to {money(totals.lines)}</span></div></div>}
              {totals.state === "off" && (
                <>
                  <div className="sp-totals off" data-testid="sp-totals" data-state="off" role="alert"><Alert size={18} /><div><strong>{totals.diff === null ? "The amount due isn't a dollar amount" : `Off by ${money(Math.abs(totals.diff))}`}</strong><span className="d">Bill says {totals.sheet === null ? "something unreadable" : money(totals.sheet)} · lines add to {money(totals.lines)}.</span></div></div>
                  <label className="sp-confirm">
                    <input type="checkbox" className="fhg-check" checked={sheetWrong} onChange={(e) => setSheetWrong(e.target.checked)} data-testid="sp-sheet-wrong" />
                    <span><strong>The lines are right. The total on the bill is wrong.</strong><span className="d">Tick this only after you have compared the lines with the photo. The payment notes that you confirmed it.</span></span>
                  </label>
                </>
              )}
              <h3 style={{ font: "600 15px var(--fhg-sans)", margin: "20px 0 4px" }}>By fund</h3>
              {[...perFund.entries()].map(([id, c]) => <div className="fhg-kv" key={id}><span className="fhg-muted">{fundOf.get(id)?.name ?? "Fund"}</span><b>{money(c)}</b></div>)}
              <div className="fhg-kv total"><span>Total</span><b data-testid="sp-total">{money(total)}</b></div>
              <div className="sp-savebar">
                <button className="fhg-btn primary" onClick={save} disabled={busy || !canEdit || !check.ok || !fromId} data-testid="sp-save">{busy ? "Saving…" : "Save payment"}</button>
                <button className="fhg-link" onClick={onStartOver} disabled={busy}>Start over</button>
                <span className="note" data-testid="sp-save-note">{check.ok ? "You save it. The Smart plan never saves or posts anything by itself." : check.reason}</span>
              </div>
              {error && <div className="fhg-note bad" role="alert">{error}</div>}
            </section>
          </div>
        </div>
      </div>
    </>
  );
};

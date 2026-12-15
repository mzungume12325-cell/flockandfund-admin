import React from "react";
import { acctGet, acctPost, type BankItem, type BankLine, type BankLines, type Chart, type Status } from "./api";
import { smartStatus } from "./smart/smartApi";
import { PREPARED_CHANGED } from "./smart/bookkeeper/keeper";
import { csvHeader, firstRowIsData, guessMapping, money, shortDate, type BankMapping } from "./format";
import { access } from "./access";
import { ErrorNote, Field, Loading, Money, PageTop, useLoad } from "./ui";
import { ReconcileCard } from "./ReconcileCard";

// Figma: Treasurer / "Match bank lines — desktop" (10:62).

interface ImportResult { added: number; skipped: number; matched: number; voidedCheckLines: string[]; noAmountLines: number[] }
interface PendingFile { fileName: string; text: string; headers: string[]; mapping: Partial<BankMapping> }
type Run = (work: () => Promise<unknown>, after?: string) => Promise<void>;

const KIND: Record<string, string> = {
  deposit: "Deposit",
  money_out: "Money out",
  transfer: "Transfer",
  gift: "Gift",
  bank_line: "Bank line",
  opening_balance: "From before the books started",
  payout: "Stripe payout",
  import: "From ChurchTrac"
};

export const BankPage: React.FC = () => {
  const base = useLoad(async () => {
    const [status, chart] = await Promise.all([acctGet<Status>("/status"), acctGet<Chart>("/chart")]);
    return { status, chart };
  });
  const [bankId, setBankId] = React.useState("");
  const [showAll, setShowAll] = React.useState(false);
  const lines = useLoad(() => (bankId ? acctGet<BankLines>(`/bank/accounts/${bankId}/lines${showAll ? "?show=all" : ""}`) : Promise.resolve(null)), [bankId, showAll]);
  const [error, setError] = React.useState<string | null>(null);
  const [note, setNote] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);
  const [version, setVersion] = React.useState(0); // bumps after every change, so the statement check re-reads
  const [pending, setPending] = React.useState<PendingFile | null>(null);
  const fileInput = React.useRef<HTMLInputElement>(null);
  const may = access();

  React.useEffect(() => {
    if (base.data && !bankId) setBankId(base.data.chart.bankAccounts[0]?.id ?? "");
  }, [base.data, bankId]);

  if (base.error) return <div className="fhg-body"><ErrorNote error={base.error} /></div>;
  if (!base.data) return <Loading />;
  const { chart, status } = base.data;
  const bank = chart.bankAccounts.find((b) => b.id === bankId);

  const run: Run = async (work, after) => {
    setBusy(true);
    setError(null);
    try {
      await work();
      if (after) setNote(after);
      lines.reload();
      setVersion((v) => v + 1);
    } catch (e) { setError((e as Error).message); }
    setBusy(false);
  };

  const send = (fileName: string, text: string, mapping: Partial<BankMapping>) => run(async () => {
    const r = await acctPost<ImportResult>(`/bank/accounts/${bankId}/import`, { fileName, text, mapping });
    setPending(null);
    // Smart plan: get the new lines ready for "Prepared for you" (one request for the whole file). Nothing is posted.
    void smartStatus().then((s) => (s.bookkeeper ? acctPost("/smart/bookkeeper/prepare") : null)).then(() => window.dispatchEvent(new Event(PREPARED_CHANGED))).catch(() => { /* the lines still wait here */ });
    const bits = [`${r.added} new ${r.added === 1 ? "line" : "lines"}`];
    if (r.matched) bits.push(`${r.matched} matched by ${r.matched === 1 ? "itself" : "themselves"}`);
    if (r.skipped) bits.push(`${r.skipped} already here, skipped`);
    if (r.noAmountLines.length) bits.push(`${r.noAmountLines.length} without an amount, left out`);
    setNote(`${fileName}: ${bits.join(" · ")}.${r.voidedCheckLines.length ? " One or more lines carry the number of a check you voided: look at those first." : ""}`);
  });

  const onFile = async (file: File | undefined) => {
    if (!file) return;
    setError(null);
    setNote(null);
    if (file.size > 5_000_000) { setError("That file is over 5 MB. Download a shorter date range from the bank and try again."); return; }
    const text = await file.text();
    if (fileInput.current) fileInput.current.value = "";
    const headers = csvHeader(text).filter(Boolean);
    if (headers.length < 2) {
      setError("That doesn't look like a CSV file from a bank. Download the account activity as CSV (sometimes called \"spreadsheet\" or \"Excel\") and choose that file.");
      return;
    }
    if (firstRowIsData(headers)) {
      setError("This file has no row of column names at the top: its first row is already a bank line, and it would be lost. Open the file in a spreadsheet, add a first row such as Date, Description, Amount, save it and choose it again.");
      return;
    }
    const guess = guessMapping(headers);
    if (guess.complete) await send(file.name, text, guess.mapping);
    else setPending({ fileName: file.name, text, headers, mapping: guess.mapping });
  };

  const all = lines.data?.lines ?? [];
  const open = lines.data?.openItems ?? [];
  const todo = all.filter((l) => !l.ignoredReason && l.matches.length === 0);
  const m = pending?.mapping;
  const mappingReady = !!m && !!m.date && !!m.description && (!!m.amount || (!!m.debit && !!m.credit));
  const setMap = (patch: Partial<BankMapping>) => setPending((p) => (p ? { ...p, mapping: { ...p.mapping, ...patch } } : p));
  const column = (label: string, key: "date" | "description" | "amount" | "debit" | "credit" | "checkNumber", optional = false) => (
    <Field label={label}>
      <select value={pending?.mapping[key] ?? ""} onChange={(e) => setMap({ [key]: e.target.value || undefined })}>
        <option value="">{optional ? "None" : "Choose…"}</option>
        {pending?.headers.map((h) => <option key={h} value={h}>{h}</option>)}
      </select>
    </Field>
  );
  const needs = todo.length ? `${todo.length} ${todo.length === 1 ? "line needs" : "lines need"} you` : "nothing needs you";

  return (
    <>
      <PageTop title="Match bank lines" back={{ to: "/accounting", label: "Overview" }} sub={bank ? `${bank.name}${bank.last4 ? ` ••${bank.last4}` : ""} · ${needs}` : "No bank account yet"}>
        {chart.bankAccounts.length > 1 && (
          <select className="fhg-input" style={{ width: "auto" }} aria-label="Bank account" value={bankId} onChange={(e) => setBankId(e.target.value)}>
            {chart.bankAccounts.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
          </select>
        )}
        <input ref={fileInput} type="file" accept=".csv,text/csv" className="fhg-sr" aria-label="Bank file" onChange={(e) => onFile(e.target.files?.[0])} />
        {may.edit && <button className="fhg-btn primary" disabled={busy || !bankId} onClick={() => fileInput.current?.click()}>Import a bank file</button>}
      </PageTop>
      <div className="fhg-body">
        {note && <div className="fhg-note ok" role="status" style={{ marginTop: 0 }}>✓  {note}</div>}
        <ErrorNote error={error} />

        {pending && (
          <section className="fhg-card">
            <div className="fhg-head"><h2 className="fhg-h2">Which column is which?</h2><span className="fhg-muted fhg-small">{pending.fileName}</span></div>
            <p className="fhg-muted" style={{ marginBottom: 12 }}>We couldn't tell from the column names. Pick them once; the amounts are either one column or two (money out and money in).</p>
            <div className="fhg-fields">
              {column("Date", "date")}
              {column("Description", "description")}
              {column("Amount (one column)", "amount", true)}
              {column("Money out", "debit", true)}
              {column("Money in", "credit", true)}
              {column("Check number", "checkNumber", true)}
              <Field label="Dates are written">
                <select value={pending.mapping.dateOrder ?? "MDY"} onChange={(e) => setMap({ dateOrder: e.target.value as BankMapping["dateOrder"] })}>
                  <option value="MDY">Month / day / year</option>
                  <option value="DMY">Day / month / year</option>
                  <option value="YMD">Year - month - day</option>
                </select>
              </Field>
            </div>
            <div className="fhg-actions" style={{ marginTop: 16 }}>
              <button className="fhg-btn primary small" disabled={busy || !mappingReady} onClick={() => send(pending.fileName, pending.text, pending.mapping)}>Import</button>
              <button className="fhg-link small" onClick={() => setPending(null)}>Cancel</button>
            </div>
          </section>
        )}

        <section className="fhg-card">
          <div className="fhg-head">
            <h2 className="fhg-h2">{showAll ? "Every line" : "Lines that need you"}</h2>
            <button className="fhg-link small" onClick={() => setShowAll((s) => !s)}>{showAll ? "Show only what needs me" : "Show matched and ignored too"}</button>
          </div>
          {lines.error && <ErrorNote error={lines.error} />}
          {!lines.data && !lines.error && <p className="fhg-muted" role="status">Loading…</p>}
          {lines.data && all.length === 0 && (
            <div className="fhg-note ok">
              {showAll ? "No bank lines yet. Download this account's activity from your bank as a CSV file and import it." : "✓  Nothing needs you. Import this month's bank file when you have it."}
            </div>
          )}
          {all.map((l) => <Line key={l.id} line={l} open={open} chart={chart} generalFundId={status.settings?.generalFundId ?? ""} mayEdit={may.edit} busy={busy} run={run} />)}
        </section>

        {bankId && <ReconcileCard bankAccountId={bankId} today={status.today ?? ""} mayEdit={may.edit} version={version} />}

        {open.length > 0 && (
          <section className="fhg-card">
            <div className="fhg-head"><h2 className="fhg-h2">In the books, not at the bank yet</h2><span className="fhg-muted fhg-small">{open.length} {open.length === 1 ? "item" : "items"}</span></div>
            <p className="fhg-muted fhg-small" style={{ marginBottom: 4 }}>Deposits on their way and checks nobody has cashed. They clear when a bank line matches them.</p>
            {open.map((i) => (
              <div className="fhg-row" key={i.entryId ?? i.cutoverItemId}>
                <span className="when">{shortDate(i.date)}</span>
                <span className="what">
                  <strong>{i.memo || KIND[i.sourceType] || "Entry"}</strong>
                  <span>{KIND[i.sourceType] ?? "Entry"}{i.checkNumber ? ` · Check #${i.checkNumber}` : ""}{i.entryNumber ? ` · No. ${i.entryNumber}` : ""}</span>
                </span>
                <span />
                <span className="amt"><Money cents={i.amountCents} sign /></span>
              </div>
            ))}
          </section>
        )}
      </div>
    </>
  );
};

const itemRef = (i: BankItem) => (i.entryId ? { entryId: i.entryId } : { cutoverItemId: i.cutoverItemId });
const keyOf = (i: BankItem) => i.entryId ?? i.cutoverItemId ?? "";
const describe = (i: BankItem) => `${i.memo || KIND[i.sourceType] || "Entry"} · ${shortDate(i.date)} · ${money(i.amountCents, { sign: true })}`;

interface LineProps { line: BankLine; open: BankItem[]; chart: Chart; generalFundId: string; mayEdit: boolean; busy: boolean; run: Run }

const Line: React.FC<LineProps> = ({ line, open, chart, generalFundId, mayEdit, busy, run }) => {
  const [mode, setMode] = React.useState<"" | "add" | "ignore" | "pick">("");
  const moneyIn = line.amountCents > 0;
  // Money out is usually an expense; money in that isn't a recorded deposit is usually other income.
  const accounts = chart.accounts.filter((a) => a.active && !a.systemRole && (moneyIn ? a.type === "income" : a.type === "expense"));
  const funds = chart.funds.filter((f) => f.active);
  const [accountId, setAccountId] = React.useState("");
  const [fundId, setFundId] = React.useState(generalFundId);
  const [reason, setReason] = React.useState("");
  const [pickKey, setPickKey] = React.useState("");

  const matched = line.matches.length > 0;
  const sameAmount = open.filter((i) => i.amountCents === line.amountCents);
  const byCheck = line.checkNumber ? sameAmount.find((i) => i.checkNumber === line.checkNumber) : undefined;
  const suggestion = byCheck ?? (sameAmount.length === 1 ? sameAmount[0] : undefined);
  const post = (path: string, body: unknown, after: string) => run(() => acctPost(`/bank/lines/${line.id}/${path}`, body), after);
  // What this church chose last time for the same payee, if that category and fund still exist.
  const lastAccount = line.lastTime ? accounts.find((a) => a.id === line.lastTime!.accountId) : undefined;
  const lastFund = line.lastTime ? funds.find((f) => f.id === line.lastTime!.fundId) : undefined;
  // A Stripe payout the books don't have yet: it matches by itself once Stripe reports it, and is
  // never offered as income (its gifts are already in the books).
  const stripeWaiting = !suggestion && !!line.stripePayout;
  const again = !suggestion && !stripeWaiting && lastAccount && lastFund ? { accountId: lastAccount.id, fundId: lastFund.id, label: `${lastAccount.name} · ${lastFund.name}` } : null;
  const hint = suggestion
    ? "Same amount, still waiting for the bank."
    : stripeWaiting ? "It matches by itself once Stripe reports it, usually within a day. Don't add it as income: the gifts in it are already in your books."
    : again ? `Last time this went to ${again.label}.`
      : moneyIn ? "Is this a deposit you haven't recorded, or other income?" : "Is this a payment you haven't recorded? Add it here.";

  return (
    <div className={"fhg-line" + (!matched && !line.ignoredReason ? " todo" : "")}>
      <span className="fhg-muted fhg-small">{shortDate(line.txnDate)}</span>
      <span className="desc">{line.description}{line.checkNumber ? <span className="fhg-muted fhg-small"> · #{line.checkNumber}</span> : null}</span>
      <span className="amt"><Money cents={line.amountCents} sign /></span>
      <span className="mark" aria-hidden="true">{matched ? "=" : line.ignoredReason ? "–" : "?"}</span>
      <div className="book">
        {matched && (
          <>
            <strong>{line.matches.map((x) => x.memo || KIND[x.sourceType ?? ""] || "From before the books started").join(" + ")}</strong>
            <span className="hint">{line.matches.map((x) => (x.entryNumber ? `No. ${x.entryNumber}` : "Opening item")).join(", ")}</span>
          </>
        )}
        {!matched && line.ignoredReason && <><strong>Ignored</strong><span className="hint">{line.ignoredReason}</span></>}
        {!matched && !line.ignoredReason && (
          <>
            <strong>{suggestion ? `Looks like: ${describe(suggestion)}` : stripeWaiting ? "Stripe payout, not in your books yet" : "No match found in the books"}</strong>
            <span className="hint">{hint}</span>
            {mayEdit && mode === "" && (
              <div className="choices">
                {suggestion && <button className="fhg-btn small primary" disabled={busy} onClick={() => post("match", { items: [itemRef(suggestion)] }, "Matched.")}>Yes, match</button>}
                {open.length > 0 && <button className="fhg-link small" onClick={() => setMode("pick")}>{suggestion ? "Pick another" : "Match to something in the books"}</button>}
                {again && <button className="fhg-btn small primary" disabled={busy} onClick={() => post("post", { accountId: again.accountId, fundId: again.fundId }, `Added ${money(line.amountCents, { sign: true })} as ${again.label}, same as last time.`)}>Same as last time</button>}
                {!stripeWaiting && <button className="fhg-link small" onClick={() => { setAccountId(""); setMode("add"); }}>{again ? "Something else" : "Add it to the books"}</button>}
                <button className="fhg-link small" onClick={() => setMode("ignore")}>Ignore</button>
              </div>
            )}
            {mode === "pick" && (
              <div className="choices">
                <select className="fhg-input tight" style={{ maxWidth: 360 }} aria-label="Item in the books" value={pickKey} onChange={(e) => setPickKey(e.target.value)}>
                  <option value="">Choose…</option>
                  {open.map((i) => <option key={keyOf(i)} value={keyOf(i)}>{describe(i)}</option>)}
                </select>
                <button className="fhg-btn small" disabled={busy || !pickKey} onClick={() => post("match", { items: [itemRef(open.find((i) => keyOf(i) === pickKey)!)] }, "Matched.")}>Match</button>
                <button className="fhg-link small" onClick={() => setMode("")}>Cancel</button>
              </div>
            )}
            {mode === "add" && (
              <div className="choices">
                <select className="fhg-input tight" style={{ maxWidth: 240 }} aria-label={moneyIn ? "Counts as" : "Spent on"} value={accountId} onChange={(e) => setAccountId(e.target.value)}>
                  <option value="">{moneyIn ? "Counts as…" : "Spent on…"}</option>
                  {accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
                </select>
                <select className="fhg-input tight" style={{ maxWidth: 200 }} aria-label="Fund" value={fundId} onChange={(e) => setFundId(e.target.value)}>
                  {funds.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
                </select>
                <button className="fhg-btn small" disabled={busy || !accountId || !fundId} onClick={() => post("post", { accountId, fundId }, `Added ${money(line.amountCents, { sign: true })} to the books and matched it.`)}>Add and match</button>
                <button className="fhg-link small" onClick={() => setMode("")}>Cancel</button>
              </div>
            )}
            {mode === "ignore" && (
              <div className="choices">
                <input className="fhg-input tight" style={{ maxWidth: 320 }} aria-label="Why ignore this line" placeholder="Why? e.g. the bank listed it twice" value={reason} maxLength={200} onChange={(e) => setReason(e.target.value)} />
                <button className="fhg-btn small" disabled={busy || reason.trim().length < 3} onClick={() => post("ignore", { reason: reason.trim() }, "Line ignored. It stays on record with your reason.")}>Ignore</button>
                <button className="fhg-link small" onClick={() => setMode("")}>Cancel</button>
              </div>
            )}
          </>
        )}
      </div>
      <span className="state">
        {mayEdit && matched && (line.matches.some((x) => x.sourceType === "bank_line")
          ? <button className="fhg-link small" disabled={busy} onClick={() => post("unpost", {}, "Taken back off the books. Add it again with the right category.")}>Take it back</button>
          : <button className="fhg-link small" disabled={busy} onClick={() => post("unmatch", {}, "Match undone.")}>Undo</button>)}
        {mayEdit && !matched && line.ignoredReason && <button className="fhg-link small" disabled={busy} onClick={() => post("ignore", { reason: null }, "Line is back on the list.")}>Bring back</button>}
      </span>
    </div>
  );
};

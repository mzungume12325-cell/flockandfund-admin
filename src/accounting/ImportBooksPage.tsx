import React from "react";
import { acctGet, acctPost, type Account, type Chart, type Fund, type Status } from "./api";
import { csvHeader, friendly, longDate, money, parseMoney, shortDate } from "./format";
import { access } from "./access";
import { Badge, ErrorNote, Field, Loading, Money, PageTop, useLoad } from "./ui";
import { SPREADSHEET_ACCEPT, isExcelName, isOldExcelName, readExcel, toCsv } from "../churchtracImport/spreadsheet";

// Figma: Treasurer / "Bring in ChurchTrac books" 1 to 5 (106:110, 107:156, 107:322, 108:225, 108:399).
//
// A church that kept its books in ChurchTrac brings them in here: the transaction list (saved from
// ChurchTrac's accounting search as CSV or Excel), matched name by name to our accounts and funds, and
// checked against ChurchTrac's own reports before anything is posted. An Excel file is read in the browser
// and sent as the same CSV text (../churchtracImport/spreadsheet.ts). The file is never stored;
// it travels with each request. Every entry says which import and which line it came from, so a
// whole import can be undone.

type Role = "date" | "ref" | "payee" | "account" | "type" | "category" | "fund" | "memo" | "amount" | "total" | "cleared";
type Columns = Partial<Record<Role, number>> & { dateOrder: "MDY" | "DMY" | "YMD"; signs: "signed" | "by_type" };
interface Names { accounts: { name: string; uses: number }[]; categories: { name: string; uses: number }[]; funds: { name: string; uses: number }[] }
interface Uncashed { key: string; date: string; account: string; accountId: string; kind: "outstanding_check" | "deposit_in_transit"; amountCents: number; payee: string; ref: string }
interface ReadResult { transactions: number; firstDate: string | null; lastDate: string | null; skippedLines: { line: number; reason: string }[]; headerLine: boolean; names: Names; hasCleared: boolean; uncashed: Uncashed[] }
interface PlanRow { key: string; lines: number[]; date: string; description: string; kindLabel: string; amountCents: number; status: "ready" | "already_imported" | "before_start" | "problem" | "skipped"; reason: string | null; entryNumber: number | null; entryLines: { accountName: string; fundName: string; amountCents: number }[] }
interface CheckRow { label: string; from: string[]; theirsCents: number | null; oursCents: number; differenceCents: number }
interface CheckSection { kind: string; title: string; rows: CheckRow[]; unmatched: string[]; ok: boolean }
interface Preview {
  rows: PlanRow[]; counts: Record<PlanRow["status"], number>; firstDate: string | null; lastDate: string | null; cutoverDate: string | null;
  giftEntriesInRange: number; unmapped: { accounts: string[]; categories: string[]; funds: string[] }; check: { ok: boolean; sections: CheckSection[] } | null
}
interface ImportResult { importId: string | null; posted: number; alreadyImported: number; beforeStart: number; skipped: number; entryNumbers: { first: number; last: number } | null }
interface PastImport { importId: string; entries: number; undone: number; firstDate: string; lastDate: string; importedAt: string; importedBy: string; moneyInCents: number; moneyOutCents: number }
type ReportLine = { name: string; cents: number };
/** An Excel report keeps its sheets (as CSV text), so another sheet can be chosen. */
interface Report { fileName: string; lines: ReportLine[]; sheets?: { name: string; text: string }[]; sheet?: number }
type FileSheets = { name: string; text: string }[];

/** A chosen file as CSV text, one per sheet (a CSV file is one sheet). Throws a plain-language error. */
async function fileSheets(f: File): Promise<FileSheets> {
  if (isOldExcelName(f.name)) throw new Error("That's an older Excel file (.xls). Open it in Excel and save it as .xlsx or as CSV, then choose it here.");
  if (isExcelName(f.name)) return (await readExcel(f)).map((s) => ({ name: s.name, text: toCsv(s.rows) }));
  return [{ name: "", text: await f.text() }];
}

const ROLES: [Role, string][] = [
  ["date", "Date"],
  ["ref", "Check or reference"],
  ["payee", "Payee or description"],
  ["account", "Account"],
  ["type", "Kind (deposit, expense, transfer)"],
  ["category", "Category"],
  ["fund", "Fund"],
  ["memo", "Memo"],
  ["amount", "Split amount"],
  ["total", "Total"],
  ["cleared", "Cleared"]
];
const NEW_FREE = "new:free";
const NEW_RESTRICTED = "new:restricted";
const STEPS = ["The file", "Match names", "Start day", "Check and bring in"];

/** Our guess when nothing was saved: the layout we expect from ChurchTrac (to confirm with a real file). */
function guessColumns(count: number): Columns {
  const base: Columns = { dateOrder: "MDY", signs: "signed" };
  if (count >= 11) return { ...base, date: 0, ref: 1, payee: 2, account: 3, type: 4, category: 5, fund: 6, memo: 7, amount: 8, total: 9, cleared: 10 };
  if (count >= 5) return { ...base, date: 0, ref: 1, payee: 2, account: 3, total: count - 1 };
  return { ...base, date: 0, account: 1, total: count - 1 };
}

const plain = (s: string) => s.trim().toLowerCase().replace(/^\d+\s+/, "").replace(/\s*-\s*.*$/, "").replace(/\s+fund$/, "").replace(/&/g, "and").replace(/\s+/g, " ");
/** A ChurchTrac name that reads the same as one of ours ("General Fund" and "General", "Checking - First Bank" and "1000 Checking"). */
function sameName<T extends { id: string; name: string }>(name: string, ours: T[]): string {
  const n = plain(name);
  return ours.find((o) => plain(o.name) === n)?.id ?? ours.find((o) => n && (plain(o.name).startsWith(n) || n.startsWith(plain(o.name))))?.id ?? "";
}
const label = (a: Account) => `${a.code} ${a.name}`;
const dayBefore = (iso: string) => { const d = new Date(`${iso}T00:00:00Z`); d.setUTCDate(d.getUTCDate() - 1); return d.toISOString().slice(0, 10); };
const dayAfter = (iso: string) => { const d = new Date(`${iso}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + 1); return d.toISOString().slice(0, 10); };
const isDay = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s);

export const ImportBooksPage: React.FC<{ status: Status; onOpened?: () => void }> = ({ status, onOpened }) => {
  const churchId = status.settings?.churchId ?? "";
  const store = `fhg-churchtrac-books-${churchId}`;
  /** What this computer remembers for the church: the columns and the names chosen last time. */
  const saved = (): { columns?: Columns; count?: number; names?: Record<string, Record<string, string>> } => { try { return JSON.parse(localStorage.getItem(store) ?? "{}"); } catch { return {}; } };
  const chart = useLoad(() => acctGet<Chart>("/chart"));
  const past = useLoad(() => acctGet<PastImport[]>("/import/books"));
  const { edit: mayEdit, close: mayClose } = access();
  const [openedHere, setOpenedHere] = React.useState<string | null>(null);
  /** The books had started when the screen opened, or the opening balances were set on it just now. */
  const startedBefore = !!status.openingDone;
  const started = startedBefore || !!openedHere;

  const [step, setStep] = React.useState(0);
  const [file, setFile] = React.useState<{ name: string; text: string; firstRow: string[]; sheets: FileSheets; sheet: number } | null>(null);
  const [columns, setColumns] = React.useState<Columns>({ dateOrder: "MDY", signs: "signed" });
  const [read, setRead] = React.useState<ReadResult | null>(null);
  const [names, setNames] = React.useState<{ accounts: Record<string, string>; categories: Record<string, string>; funds: Record<string, string> }>({ accounts: {}, categories: {}, funds: {} });
  const [startDay, setStartDay] = React.useState("");
  const [openReports, setOpenReports] = React.useState<{ balance: Report | null; funds: Report | null }>({ balance: null, funds: null });
  const [statement, setStatement] = React.useState<Record<string, string>>({});
  const [split, setSplit] = React.useState<{ accountId: string; fundId: string; amountCents: number }[] | null>(null);
  const [totals, setTotals] = React.useState<{ income: Report | null; balance: Report | null; funds: Report | null; from: string; to: string; asOf: string }>({ income: null, balance: null, funds: null, from: "", to: "", asOf: "" });
  const [preview, setPreview] = React.useState<Preview | null>(null);
  const [skip, setSkip] = React.useState<string[]>([]);
  const [done, setDone] = React.useState<ImportResult | null>(null);
  const [askUndo, setAskUndo] = React.useState<string | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [note, setNote] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);
  const fileInput = React.useRef<HTMLInputElement>(null);

  const run = async (work: () => Promise<void>) => {
    setError(null);
    setBusy(true);
    try { await work(); } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  };

  if (chart.error) return <div className="fhg-body"><ErrorNote error={chart.error} /></div>;
  if (!chart.data) return <Loading />;
  const moneyAccounts = chart.data.accounts.filter((a) => a.active && (a.type === "asset" || a.type === "liability") && !a.systemRole);
  const categoryAccounts = chart.data.accounts.filter((a) => a.active && (a.type === "income" || a.type === "expense" || (a.type === "liability" && !a.systemRole)));
  const funds: Fund[] = chart.data.funds.filter((f) => f.active);
  const accountName = (id: string) => { const a = chart.data!.accounts.find((x) => x.id === id); return a ? label(a) : ""; };
  const fundName = (id: string) => funds.find((f) => f.id === id)?.name ?? "";
  const cutover = startedBefore ? (status.settings?.cutoverDate ?? "").slice(0, 10) || null : openedHere ?? (isDay(startDay) ? dayBefore(startDay) : null);
  const remember = (patch: object) => { try { localStorage.setItem(store, JSON.stringify({ ...saved(), ...patch })); } catch { /* private window */ } };
  const body = (extra: object = {}) => ({ text: file!.text, columns, mapping: names, ...extra });

  // ---------- step 1: the file ----------
  const onFile = async (f: File | undefined) => {
    if (!f) return;
    setError(null);
    setRead(null);
    if (f.size > 10_000_000) { setError("That file is over 10 MB. Save a shorter date range from ChurchTrac and try again."); return; }
    let sheets: FileSheets;
    try { sheets = await fileSheets(f); } catch (e) { setError((e as Error).message); return; } finally { if (fileInput.current) fileInput.current.value = ""; }
    // An Excel file opens on its first sheet with something in it; another can be chosen below.
    openSheet(f.name, sheets, Math.max(0, sheets.findIndex((s) => s.text.trim() !== "")));
  };
  const openSheet = (name: string, sheets: FileSheets, i: number) => {
    setRead(null);
    const text = sheets[i].text;
    const firstRow = csvHeader(text);
    if (firstRow.length < 3) {
      setFile(sheets.length > 1 ? { name, text, firstRow: [], sheets, sheet: i } : null);
      setError("That doesn't look like ChurchTrac's transaction list" + (sheets.length > 1 ? " (pick another sheet)" : "") + ". In ChurchTrac, open the accounting search, choose all accounts and dates, and save the results as CSV or Excel.");
      return;
    }
    setError(null);
    setFile({ name, text, firstRow, sheets, sheet: i });
    const kept = saved();
    setColumns(kept.columns && kept.count === firstRow.length ? kept.columns : guessColumns(firstRow.length));
  };
  const roleOf = (i: number) => ROLES.find(([r]) => columns[r] === i)?.[0] ?? "";
  const setRole = (i: number, role: Role | "") => setColumns((c) => {
    const next = { ...c };
    for (const [r] of ROLES) if (next[r] === i) delete next[r];
    if (role) next[role] = i;
    return next;
  });
  const columnsReady = columns.date !== undefined && columns.account !== undefined && (columns.total !== undefined || columns.amount !== undefined);

  const readFile = () => run(async () => {
    const r = await acctPost<ReadResult>("/import/books/read", body({ mapping: {} }));
    setRead(r);
    remember({ columns, count: file!.firstRow.length });
    const pick = (list: { name: string }[], ours: { id: string; name: string }[], kept: Record<string, string> | undefined) =>
      Object.fromEntries(list.map((n) => [n.name, kept?.[n.name] && (ours.some((o) => o.id === kept[n.name]) || kept[n.name].startsWith("new:")) ? kept[n.name] : sameName(n.name, ours)]));
    const kept = saved().names;
    setNames({
      accounts: pick(r.names.accounts, moneyAccounts, kept?.accounts),
      categories: pick(r.names.categories, categoryAccounts, kept?.categories),
      funds: pick(r.names.funds, funds, kept?.funds)
    });
  });

  // ---------- step 2: names ----------
  const left = (kind: "accounts" | "categories" | "funds") => Object.values(names[kind]).filter((v) => !v).length;
  const namesReady = !!read && !left("accounts") && !left("categories") && !left("funds");
  const saveNames = () => run(async () => {
    // New funds are added now, so every later step works with real ids.
    const next = { ...names, funds: { ...names.funds } };
    for (const [name, v] of Object.entries(names.funds)) {
      if (!v.startsWith("new:")) continue;
      const { id } = await acctPost<{ id: string }>("/funds", { name: name.replace(/\s+fund$/i, "").trim() || name, restriction: v === NEW_RESTRICTED ? "with_donor" : "without_donor" });
      next.funds[name] = id;
    }
    setNames(next);
    remember({ names: next });
    chart.reload();
    if (started) await goCheck(next, cutover);
    else setStep(2);
  });

  // ---------- step 3: start day (only before the books start) ----------
  const readReport = async (f: File | undefined, put: (r: Report) => void) => {
    if (!f) return;
    await run(async () => {
      const sheets = await fileSheets(f);
      // The first sheet with names and amounts (an Excel report may start with a cover sheet).
      for (let i = 0; i < sheets.length; i++) {
        if (!sheets[i].text.trim()) continue;
        const r = await acctPost<{ lines: ReportLine[] }>("/import/books/report", { text: sheets[i].text });
        if (r.lines.length) { put({ fileName: f.name, lines: r.lines, ...(sheets.length > 1 ? { sheets, sheet: i } : {}) }); return; }
      }
      throw new Error(`No names with amounts were found in ${f.name}. Save the report from ChurchTrac as CSV or Excel and choose it again.`);
    });
  };
  const reportSheet = (value: Report, i: number, put: (r: Report) => void) => run(async () => {
    const r = await acctPost<{ lines: ReportLine[] }>("/import/books/report", { text: value.sheets![i].text });
    if (!r.lines.length) throw new Error(`No names with amounts were found on ${value.sheets![i].name || "that sheet"}. Pick another sheet.`);
    put({ ...value, lines: r.lines, sheet: i });
  });
  const typed = (text: string, put: (r: Report) => void) => run(async () => {
    const r = await acctPost<{ lines: ReportLine[] }>("/import/books/report", { text });
    put({ fileName: "typed in", lines: r.lines });
  });
  const ourAccount = (name: string) => names.accounts[name] || sameName(name, moneyAccounts);
  const ourFund = (name: string) => names.funds[name] || sameName(name, funds);
  const openingBody = () => {
    const accounts = (openReports.balance?.lines ?? []).map((l) => ({ name: l.name, accountId: ourAccount(l.name), cents: l.cents }));
    const fundLines = (openReports.funds?.lines ?? []).map((l) => ({ name: l.name, fundId: ourFund(l.name), cents: l.cents }));
    const missing = [...accounts.filter((a) => !a.accountId).map((a) => a.name), ...fundLines.filter((f) => !f.fundId).map((f) => f.name)];
    if (missing.length) throw new Error(`"${missing[0]}" in the reports isn't one of the names you matched. Check it's the same church and the same day, or match it in step 2.`);
    const main = moneyAccounts.find((a) => a.code === "1000") ?? moneyAccounts[0];
    return { accounts: accounts.map(({ accountId, cents }) => ({ accountId, cents })), funds: fundLines.map(({ fundId, cents }) => ({ fundId, cents })), mainAccountId: main?.id ?? "" };
  };
  const bankIds = new Set(chart.data.bankAccounts.map((b) => b.accountId));
  const uncashed = (read?.uncashed ?? []).filter((u) => cutover && u.date <= cutover && bankIds.has(u.accountId));
  const bookBalance = (accountId: string) => (openReports.balance?.lines ?? []).filter((l) => ourAccount(l.name) === accountId).reduce((s, l) => s + l.cents, 0);
  const statementGuess = (accountId: string) => bookBalance(accountId) + uncashed.filter((u) => u.accountId === accountId).reduce((s, u) => s + (u.kind === "outstanding_check" ? u.amountCents : -u.amountCents), 0);
  const itemAccounts = [...new Set(uncashed.map((u) => u.accountId))];

  const previewOpening = () => run(async () => {
    if (!cutover) throw new Error("Choose the first day of the books here.");
    // Read the file again with the start day, to find what hadn't cleared the bank by then.
    const r = await acctPost<ReadResult>("/import/books/read", body({ cutoverDate: cutover }));
    setRead(r);
    const s = await acctPost<{ balances: { accountId: string; fundId: string; amountCents: number }[] }>("/import/books/opening/preview", openingBody());
    setSplit(s.balances);
  });
  const postOpening = () => run(async () => {
    const statementBalances = itemAccounts.map((id) => {
      const cents = parseMoney(statement[id] ?? money(statementGuess(id)));
      if (cents === null) throw new Error(`The bank statement balance for ${accountName(id)} isn't a dollar amount.`);
      return { accountId: id, amountCents: cents };
    });
    const r = await acctPost<{ entryNumber: number; items: number }>("/import/books/opening", {
      ...openingBody(),
      cutoverDate: cutover,
      cutoverItems: uncashed.map((u) => ({ kind: u.kind, accountId: u.accountId, itemDate: u.date, amountCents: u.amountCents, payeeOrMemo: u.payee || null, checkNumber: u.ref || null })),
      statementBalances
    });
    setOpenedHere(cutover);
    await goCheck(names, cutover);
    setNote(`Opening balances set: entry no. ${r.entryNumber}${r.items ? `, with ${r.items} ${r.items === 1 ? "item" : "items"} waiting for the bank` : ""}. The books start on ${longDate(startDay)}.`);
  });

  // ---------- step 4: check and bring in ----------
  const totalsBody = () => ({
    incomeStatement: totals.income ? { from: totals.from, to: totals.to, categories: totals.income.lines } : undefined,
    balanceSheet: totals.balance ? { asOf: totals.asOf, accounts: totals.balance.lines } : undefined,
    fundSheet: totals.funds ? { asOf: totals.asOf, funds: totals.funds.lines } : undefined
  });
  const runPreview = (skipKeys = skip) => run(async () => {
    if ((totals.income && !(isDay(totals.from) && isDay(totals.to))) || ((totals.balance || totals.funds) && !isDay(totals.asOf))) throw new Error("Fill in the dates the ChurchTrac reports cover.");
    setPreview(await acctPost<Preview>("/import/books/preview", body({ skipKeys, totals: totalsBody() })));
  });
  /** On to step 4: dates for the reports from the file, and a first preview without them. */
  const goCheck = (mapping: typeof names, startsAfter: string | null) => {
    const from = startsAfter && read?.firstDate && read.firstDate <= startsAfter ? dayAfter(startsAfter) : read?.firstDate ?? "";
    setTotals((t) => ({ ...t, from: t.from || from, to: t.to || read?.lastDate || "", asOf: t.asOf || read?.lastDate || "" }));
    setStep(3);
    setPreview(null);
    return acctPost<Preview>("/import/books/preview", body({ mapping, skipKeys: skip })).then(setPreview);
  };
  const toggleSkip = (key: string) => { const next = skip.includes(key) ? skip.filter((k) => k !== key) : [...skip, key]; setSkip(next); runPreview(next); };
  const bringIn = () => run(async () => {
    const r = await acctPost<ImportResult>("/import/books", body({ skipKeys: skip }));
    setDone(r);
    setStep(4);
    past.reload();
  });
  const undo = (importId: string) => run(async () => {
    const r = await acctPost<{ undone: number }>(`/import/books/${importId}/undo`, { reason: "Undone from the ChurchTrac import screen" });
    setAskUndo(null);
    setNote(`${r.undone} ${r.undone === 1 ? "entry" : "entries"} undone. Each has a matching reversing entry in History.`);
    past.reload();
  });
  const startOver = () => { setStep(0); setFile(null); setRead(null); setPreview(null); setSkip([]); setDone(null); setTotals({ income: null, balance: null, funds: null, from: "", to: "", asOf: "" }); };

  // ---------- pieces ----------
  const select = (kind: "accounts" | "categories" | "funds", name: string, ours: { id: string; text: string }[], extra: React.ReactNode = null) => (
    <select className="fhg-input tight" aria-label={`Where ${name} goes`} value={names[kind][name] ?? ""} onChange={(e) => setNames((n) => ({ ...n, [kind]: { ...n[kind], [name]: e.target.value } }))}>
      <option value="">Choose…</option>
      {ours.map((o) => <option key={o.id} value={o.id}>{o.text}</option>)}
      {extra}
    </select>
  );
  const nameTable = (kind: "accounts" | "categories" | "funds", title: string, ours: { id: string; text: string }[], extra?: (name: string) => React.ReactNode) => (
    <section className="fhg-card">
      <div className="fhg-head"><h2 className="fhg-h2">{title}</h2>{left(kind) ? <Badge tone="danger">{left(kind)} to match</Badge> : <Badge tone="success">All matched</Badge>}</div>
      <table className="fhg-table">
        <thead><tr><th>In ChurchTrac</th><th style={{ width: 340 }}>Here</th></tr></thead>
        <tbody>
          {read!.names[kind].map((n) => (
            <tr key={n.name}>
              <td><span className="strong">{n.name}</span> <span className="fhg-muted fhg-small">· {n.uses} {n.uses === 1 ? "line" : "lines"}</span>{!names[kind][n.name] && <div className="fhg-small" style={{ color: "var(--fhg-text-danger)" }}>No match yet. Pick one{kind === "categories" ? ", or add the account on the Funds screen first" : ""}.</div>}</td>
              <td>{select(kind, n.name, ours, extra?.(n.name))}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
  const reportSlot = (title: string, value: Report | null, put: (r: Report | null) => void) => (
    // Not a <label>: it holds a button, which would take the label as its name.
    <div className="fhg-field">
      <span>{title}</span>
      {value
        ? (
          <span style={{ display: "grid", gap: 6 }}>
            <span className="fhg-kv" style={{ padding: 0 }}><span>{value.fileName}{value.sheets ? `, ${value.sheets[value.sheet ?? 0].name}` : ""} · {value.lines.length} {value.lines.length === 1 ? "line" : "lines"}</span><button className="fhg-link small" onClick={() => put(null)}>Remove</button></span>
            {value.sheets && (
              <select className="fhg-input tight" aria-label={`Sheet for ${title}`} value={value.sheet ?? 0} onChange={(e) => reportSheet(value, Number(e.target.value), put)}>
                {value.sheets.map((s, i) => <option key={i} value={i}>{s.name || `Sheet ${i + 1}`}</option>)}
              </select>
            )}
          </span>
        )
        : (
          <span style={{ display: "grid", gap: 6 }}>
            <input type="file" accept={SPREADSHEET_ACCEPT} aria-label={title} onChange={(e) => readReport(e.target.files?.[0], put)} />
            <TypeIn onDone={(text) => typed(text, put)} />
          </span>
        )}
    </div>
  );
  const steps = (
    <div className="fhg-stepper" style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 24 }}>
      {STEPS.map((s, i) => (startedBefore && i === 2 ? null : <Badge key={s} tone={i === step ? "brand" : i < step ? "success" : "neutral"}>{`${i + 1}  ${s}`}</Badge>))}
    </div>
  );

  const pastCard = past.data && past.data.length > 0 && (
    <section className="fhg-card">
      <h2 className="fhg-h2" style={{ marginBottom: 8 }}>Past imports</h2>
      <table className="fhg-table">
        <thead><tr><th>Brought in</th><th>Dates</th><th className="r">Entries</th><th className="r" /></tr></thead>
        <tbody>
          {past.data.map((p) => {
            const live = p.entries - p.undone;
            return (
              <React.Fragment key={p.importId}>
                <tr>
                  <td className="strong">{shortDate(p.importedAt.slice(0, 10))}, {p.importedAt.slice(0, 4)}</td>
                  <td className="fhg-muted">{shortDate(p.firstDate)} – {longDate(p.lastDate)}</td>
                  <td className="r strong">{p.entries}</td>
                  <td className="r">{live === 0 ? <Badge>Undone</Badge> : mayClose ? <button className="fhg-link small" onClick={() => setAskUndo(p.importId)}>Undo this import</button> : null}</td>
                </tr>
                {askUndo === p.importId && (
                  <tr className="group">
                    <td colSpan={4} style={{ fontWeight: 400 }}>
                      <p><b>Undo the {longDate(p.importedAt.slice(0, 10))} import?</b> Each of its {live} {live === 1 ? "entry gets" : "entries get"} a matching reversing entry dated today. Nothing is deleted, so History still shows both.</p>
                      <p style={{ marginTop: 12, display: "flex", gap: 12 }}>
                        <button className="fhg-btn primary small" disabled={busy} onClick={() => undo(p.importId)}>{busy ? "Undoing…" : `Undo ${live} ${live === 1 ? "entry" : "entries"}`}</button>
                        <button className="fhg-btn small" onClick={() => setAskUndo(null)}>Keep them</button>
                      </p>
                    </td>
                  </tr>
                )}
              </React.Fragment>
            );
          })}
        </tbody>
      </table>
    </section>
  );

  const top = (
    <PageTop
      title="Bring in your ChurchTrac books"
      back={startedBefore ? { to: "/accounting/history", label: "History" } : { to: "/accounting", label: "Setting up" }}
      sub={step === 4
        ? "Every entry from ChurchTrac says where it came from, so you can find it in History or undo the whole import."
        : "For the months you keep both books side by side. Each ChurchTrac transaction becomes one entry here, in its fund. Nothing is posted until the last step, and a whole import can be undone."}
    />
  );
  if (!mayEdit) {
    return <>{top}<div className="fhg-body"><div className="fhg-note warn">Your role can look at the books but can't bring anything in. Ask a church admin for the Accounting Edit permission.</div>{pastCard}</div></>;
  }

  return (
    <>
      {top}
      <div className="fhg-body">
        {step < 4 && steps}
        {note && <div className="fhg-note ok" role="status" style={{ marginTop: 0, marginBottom: 16 }}>{note}</div>}

        {step === 0 && (
          <div className="fhg-cols">
            <div className="fhg-stack">
              <section className="fhg-card">
                <h2 className="fhg-h2" style={{ marginBottom: 8 }}>ChurchTrac's transaction list</h2>
                <p className="fhg-muted" style={{ marginBottom: 12 }}>In ChurchTrac, open the accounting search, choose all accounts and all dates, and save the results as CSV or Excel. Bring in the same file again later and only the new lines come in.</p>
                <input ref={fileInput} type="file" accept={SPREADSHEET_ACCEPT} aria-label="ChurchTrac transaction list" onChange={(e) => onFile(e.target.files?.[0])} />
                {file && <p className="fhg-small" style={{ marginTop: 8 }}><b>{file.name}</b>{file.firstRow.length > 0 && ` · ${file.firstRow.length} columns`}</p>}
                {file && file.sheets.length > 1 && (
                  <label className="fhg-small" style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap", marginTop: 8 }}>
                    <span>This file has {file.sheets.length} sheets. Read</span>
                    <select className="fhg-input tight" style={{ width: 220 }} aria-label="Sheet to read" value={file.sheet} onChange={(e) => openSheet(file.name, file.sheets, Number(e.target.value))}>
                      {file.sheets.map((s, i) => <option key={i} value={i}>{s.name || `Sheet ${i + 1}`}</option>)}
                    </select>
                  </label>
                )}
              </section>
              {file && file.firstRow.length > 0 && (
                <section className="fhg-card">
                  <h2 className="fhg-h2" style={{ marginBottom: 8 }}>Which column is which</h2>
                  <p className="fhg-muted" style={{ marginBottom: 12 }}>ChurchTrac's file has no headings, so tell us once what each column holds. We remember it for next time.</p>
                  <div className="fhg-scroll">
                    <table className="fhg-table">
                      <thead><tr><th>Column</th><th>First row</th><th style={{ width: 280 }}>Holds</th></tr></thead>
                      <tbody>
                        {file.firstRow.map((cell, i) => (
                          <tr key={i}>
                            <td className="strong">Column {i + 1}</td>
                            <td className="fhg-muted">{cell || "(empty)"}</td>
                            <td>
                              <select className="fhg-input tight" aria-label={`Column ${i + 1} holds`} value={roleOf(i)} onChange={(e) => setRole(i, e.target.value as Role | "")}>
                                <option value="">Not used</option>
                                {ROLES.map(([r, t]) => <option key={r} value={r}>{t}</option>)}
                              </select>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  <div className="fhg-fields" style={{ marginTop: 16 }}>
                    <Field label="Dates are written">
                      <select value={columns.dateOrder} onChange={(e) => setColumns((c) => ({ ...c, dateOrder: e.target.value as Columns["dateOrder"] }))}>
                        <option value="MDY">Month / day / year</option><option value="DMY">Day / month / year</option><option value="YMD">Year-month-day</option>
                      </select>
                    </Field>
                    <Field label="Money out is shown">
                      <select value={columns.signs} onChange={(e) => setColumns((c) => ({ ...c, signs: e.target.value as Columns["signs"] }))}>
                        <option value="signed">With a minus sign</option><option value="by_type">Without a sign: the kind column says which way</option>
                      </select>
                    </Field>
                  </div>
                </section>
              )}
            </div>
            <aside className="fhg-stack">
              {read && (
                <section className="fhg-card">
                  <h2 className="fhg-h2" style={{ marginBottom: 8 }}>What we read</h2>
                  <div className="fhg-kv"><span className="fhg-muted">Transactions</span><b>{read.transactions}</b></div>
                  <div className="fhg-kv"><span className="fhg-muted">Dates</span><b>{read.firstDate ? `${shortDate(read.firstDate)} – ${longDate(read.lastDate!)}` : "none"}</b></div>
                  <div className="fhg-kv"><span className="fhg-muted">Accounts</span><b>{read.names.accounts.length}</b></div>
                  <div className="fhg-kv"><span className="fhg-muted">Categories</span><b>{read.names.categories.length}</b></div>
                  <div className="fhg-kv"><span className="fhg-muted">Funds</span><b>{read.names.funds.length}</b></div>
                  <div className="fhg-kv"><span className="fhg-muted">Lines left out</span><b>{read.skippedLines.length}</b></div>
                  {read.skippedLines.slice(0, 3).map((s) => <p key={s.line} className="fhg-small fhg-muted">Line {s.line}: {s.reason}</p>)}
                </section>
              )}
              {!read
                ? <button className="fhg-btn primary wide" disabled={!file || !file.firstRow.length || !columnsReady || busy} onClick={readFile}>{busy ? "Reading…" : columnsReady || !file ? "Read the file" : "Choose the date, account and total columns"}</button>
                : <button className="fhg-btn primary wide" disabled={busy} onClick={() => setStep(1)}>Next: match the names</button>}
              {read && <button className="fhg-link small" onClick={() => setRead(null)}>Change the columns</button>}
              <ErrorNote error={error} />
              <p className="fhg-small fhg-muted">A split deposit is read as one transaction. Check the first rows look right before going on.</p>
              {pastCard}
            </aside>
          </div>
        )}

        {step === 1 && read && (
          <div className="fhg-cols">
            <div className="fhg-stack">
              {nameTable("accounts", "Bank and card accounts", moneyAccounts.map((a) => ({ id: a.id, text: label(a) })))}
              {read.names.categories.length > 0 && nameTable("categories", "Income and expense categories", categoryAccounts.map((a) => ({ id: a.id, text: label(a) })))}
              {nameTable("funds", "Funds", funds.map((f) => ({ id: f.id, text: f.name + (f.restriction === "with_donor" ? " (given for a purpose)" : "") })), (name) => (
                <>
                  <option value={NEW_FREE}>Add as a new fund: {name}</option>
                  <option value={NEW_RESTRICTED}>Add as a new fund given for a purpose: {name}</option>
                </>
              ))}
              <div className="fhg-note warn" style={{ marginTop: 0 }}>Money given for one purpose must stay in a fund marked that way. A new fund is added when you go on to the next step.</div>
            </div>
            <aside className="fhg-stack">
              <section className="fhg-card">
                <h2 className="fhg-h2" style={{ marginBottom: 8 }}>Still to match</h2>
                {(["accounts", "categories", "funds"] as const).map((k) => (
                  <div className="fhg-kv" key={k}><span className="fhg-muted">{k[0].toUpperCase() + k.slice(1)}</span>{left(k) ? <Badge tone="danger">{left(k)} of {read.names[k].length} left</Badge> : <Badge tone="success">All {read.names[k].length} matched</Badge>}</div>
                ))}
              </section>
              <button className="fhg-btn primary wide" disabled={!namesReady || busy} onClick={saveNames}>{busy ? "Saving…" : started ? "Next: check and bring in" : "Next: the start day"}</button>
              <button className="fhg-link small" onClick={() => setStep(0)}>Back to the file</button>
              <ErrorNote error={error} />
              <p className="fhg-small fhg-muted">Your choices are saved on this computer, so the next file goes faster.</p>
            </aside>
          </div>
        )}

        {step === 2 && read && (
          <div className="fhg-cols">
            <div className="fhg-stack">
              <section className="fhg-card">
                <h2 className="fhg-h2" style={{ marginBottom: 8 }}>Balances on the start day</h2>
                <p className="fhg-muted" style={{ marginBottom: 12 }}>Your books here start from one day. Everything before it arrives as one opening balance, taken from ChurchTrac's Balance Sheet and Fund Sheet for the day before. We split each fund across the bank accounts for you.</p>
                <div className="fhg-fields">
                  <Field label="First day in these books"><input type="date" value={startDay} max={status.today} onChange={(e) => { setStartDay(e.target.value); setSplit(null); }} /></Field>
                  {reportSlot(`Balance Sheet${cutover ? `, ${longDate(cutover)}` : ""}`, openReports.balance, (r) => { setOpenReports((o) => ({ ...o, balance: r })); setSplit(null); })}
                  {reportSlot(`Fund Sheet${cutover ? `, ${longDate(cutover)}` : ""}`, openReports.funds, (r) => { setOpenReports((o) => ({ ...o, funds: r })); setSplit(null); })}
                </div>
              </section>
              {split && (
                <section className="fhg-card">
                  <h2 className="fhg-h2" style={{ marginBottom: 8 }}>Opening balances</h2>
                  <table className="fhg-table">
                    <thead><tr><th>Account</th><th>Fund</th><th className="r">Amount</th></tr></thead>
                    <tbody>
                      {split.map((b, i) => <tr key={i}><td className="strong">{accountName(b.accountId)}</td><td className="fhg-muted">{fundName(b.fundId)}</td><td className="r"><Money cents={b.amountCents} />{chart.data!.accounts.find((a) => a.id === b.accountId)?.type === "liability" ? " owed" : ""}</td></tr>)}
                      <tr className="total"><td>Funds total</td><td className="fhg-small" style={{ color: "var(--fhg-text-success)" }}>matches both reports</td><td className="r fhg-num">{money((openReports.funds?.lines ?? []).reduce((s, l) => s + l.cents, 0))}</td></tr>
                    </tbody>
                  </table>
                </section>
              )}
              {split && uncashed.length > 0 && (
                <section className="fhg-card">
                  <h2 className="fhg-h2" style={{ marginBottom: 8 }}>Not cleared at the start</h2>
                  <p className="fhg-muted" style={{ marginBottom: 12 }}>These were in ChurchTrac before the start day but not on a bank statement yet. They wait for the bank here, so the first match comes out right.</p>
                  <table className="fhg-table">
                    <tbody>
                      {uncashed.map((u) => (
                        <tr key={u.key}>
                          <td className="fhg-muted">{shortDate(u.date)}</td>
                          <td className="strong">{u.ref ? `Check ${u.ref} · ` : ""}{u.payee || u.account}</td>
                          <td><Badge tone="accent">{u.kind === "outstanding_check" ? "Check not cashed" : "Deposit not on the statement"}</Badge></td>
                          <td className="r strong"><Money cents={u.amountCents} /></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  <div className="fhg-fields" style={{ marginTop: 16 }}>
                    {itemAccounts.map((id) => (
                      <Field key={id} label={`Bank statement balance, ${accountName(id)}, ${cutover ? longDate(cutover) : ""}`}>
                        <input inputMode="decimal" value={statement[id] ?? money(statementGuess(id))} onChange={(e) => setStatement((s) => ({ ...s, [id]: e.target.value }))} />
                      </Field>
                    ))}
                  </div>
                </section>
              )}
            </div>
            <aside className="fhg-stack">
              {!split
                ? <button className="fhg-btn primary wide" disabled={busy || !cutover || !openReports.balance || !openReports.funds} onClick={previewOpening}>{busy ? "Working it out…" : "Work out the opening balances"}</button>
                : <button className="fhg-btn primary wide" disabled={busy || !mayClose} onClick={postOpening}>{busy ? "Setting them…" : "Set the opening balances"}</button>}
              <p className="fhg-small fhg-muted">{mayClose ? "Once set, the start day can't be changed and the balances can only be corrected by a new entry." : "Setting the opening balances needs the Accounting Close permission. Ask a church admin."}</p>
              <button className="fhg-link small" onClick={() => setStep(1)}>Back to the names</button>
              <ErrorNote error={error} />
            </aside>
          </div>
        )}

        {step === 3 && (
          <>
            {!preview && !error && <p className="fhg-muted" role="status">Working out what would be added…</p>}
            {preview && (
              <div className="fhg-stats" style={{ marginBottom: 24 }}>
                {([["Ready", preview.counts.ready, "entries to bring in"], ["Already here", preview.counts.already_imported, "skipped, nothing doubled"], ["Before the start day", preview.counts.before_start, "in the opening balance"], ["Needs a look", preview.counts.problem, preview.counts.problem ? "won't come in until fixed or left out" : "nothing"]] as const).map(([l, v, n]) => (
                  <div className="fhg-card fhg-stat" key={l}><div className="fhg-label">{l}</div><div className="v">{v}</div><div className="n">{n}</div></div>
                ))}
              </div>
            )}
            <div className="fhg-cols">
              <div className="fhg-stack">
                {preview && (
                  <section className="fhg-card">
                    <h2 className="fhg-h2" style={{ marginBottom: 8 }}>What will be added</h2>
                    <div className="fhg-scroll">
                      <table className="fhg-table">
                        <thead><tr><th>Date</th><th>ChurchTrac line</th><th>Becomes</th><th className="r">Amount</th></tr></thead>
                        <tbody>
                          {preview.rows.map((r) => (
                            <tr key={r.key}>
                              <td className="fhg-muted">{shortDate(r.date)}</td>
                              <td>
                                <div className="strong">{r.description}</div>
                                <span className="fhg-small fhg-muted">Line {r.lines.join(", ")} · </span>
                                <Badge tone={r.status === "ready" ? "success" : r.status === "problem" ? "danger" : "neutral"}>{{ ready: "Ready", already_imported: `Already here${r.entryNumber ? `, no. ${r.entryNumber}` : ""}`, before_start: "Before the start day", problem: "Needs a look", skipped: "Left out" }[r.status]}</Badge>
                                {(r.status === "problem" || r.status === "skipped") && <button className="fhg-link small" style={{ marginLeft: 8 }} onClick={() => toggleSkip(r.key)}>{r.status === "skipped" ? "Bring it in after all" : "Leave it out"}</button>}
                              </td>
                              <td className={r.status === "problem" ? "" : "fhg-muted"} style={r.status === "problem" ? { color: "var(--fhg-text-danger)" } : undefined}>
                                {r.reason ? friendly(r.reason) : (r.entryLines.length ? `${r.kindLabel}: ${[...new Set(r.entryLines.map((l) => l.accountName))].join(", ")}` : r.kindLabel)}
                                {r.entryLines.length > 0 && <div className="fhg-small">{[...new Set(r.entryLines.map((l) => l.fundName))].join(", ")}</div>}
                              </td>
                              <td className="r strong"><Money cents={r.amountCents} /></td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </section>
                )}
                <section className="fhg-card">
                  <h2 className="fhg-h2" style={{ marginBottom: 8 }}>Check against ChurchTrac's reports</h2>
                  <p className="fhg-muted" style={{ marginBottom: 12 }}>Add ChurchTrac's Income Statement, Balance Sheet and Fund Sheet for the same dates, saved as CSV or Excel, or typed in. Every line should match to the cent before you bring the books in.</p>
                  <div className="fhg-fields">
                    {reportSlot("Income Statement", totals.income, (r) => setTotals((t) => ({ ...t, income: r })))}
                    <Field label="From"><input type="date" value={totals.from} onChange={(e) => setTotals((t) => ({ ...t, from: e.target.value }))} /></Field>
                    <Field label="To"><input type="date" value={totals.to} onChange={(e) => setTotals((t) => ({ ...t, to: e.target.value }))} /></Field>
                  </div>
                  <div className="fhg-fields" style={{ marginTop: 16 }}>
                    {reportSlot("Balance Sheet", totals.balance, (r) => setTotals((t) => ({ ...t, balance: r })))}
                    {reportSlot("Fund Sheet", totals.funds, (r) => setTotals((t) => ({ ...t, funds: r })))}
                    <Field label="Both as of"><input type="date" value={totals.asOf} onChange={(e) => setTotals((t) => ({ ...t, asOf: e.target.value }))} /></Field>
                  </div>
                  <p style={{ marginTop: 16 }}><button className="fhg-btn small" disabled={busy || (!totals.income && !totals.balance && !totals.funds)} onClick={() => runPreview()}>{busy ? "Checking…" : "Check the totals"}</button></p>
                  {preview?.check && preview.check.sections.map((s) => (
                    <div key={s.kind} style={{ marginTop: 20 }}>
                      <div className="fhg-head"><h3 className="fhg-h2" style={{ fontSize: 16 }}>{s.title.replace(/(\d{4}-\d{2}-\d{2})/g, (d) => longDate(d))}</h3>{s.ok ? <Badge tone="success">Matches</Badge> : <Badge tone="danger">Differs</Badge>}</div>
                      <table className="fhg-table">
                        <thead><tr><th>Account or fund</th><th className="r">ChurchTrac</th><th className="r">Here</th><th className="r">Difference</th></tr></thead>
                        <tbody>
                          {s.rows.map((r) => (
                            <tr key={r.label} style={r.differenceCents ? { background: "var(--fhg-bg-danger-subtle)" } : undefined}>
                              <td className="strong">{r.label}</td>
                              <td className="r">{r.theirsCents === null ? "not in the report" : <Money cents={r.theirsCents} />}</td>
                              <td className="r"><Money cents={r.oursCents} /></td>
                              <td className="r strong" style={{ color: r.differenceCents ? "var(--fhg-text-danger)" : "var(--fhg-text-success)" }}>{r.differenceCents ? money(r.differenceCents, { sign: true }) : "—"}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                      {s.unmatched.length > 0 && <div className="fhg-note bad">In the report but not matched to anything here: {s.unmatched.join(", ")}. Check the names in step 2.</div>}
                    </div>
                  ))}
                  {preview?.check && !preview.check.ok && <div className="fhg-note bad">Something differs. Look at the lines that need a look, check the report dates, or fix it in ChurchTrac and save the file again.</div>}
                  {preview?.check?.ok && <div className="fhg-note ok">✓  Every account and fund matches ChurchTrac's reports.</div>}
                </section>
              </div>
              <aside className="fhg-stack">
                {preview && (
                  <section className="fhg-card">
                    <h2 className="fhg-h2" style={{ marginBottom: 8 }}>If you bring these in</h2>
                    <div className="fhg-kv"><span className="fhg-muted">Entries</span><b>{preview.counts.ready}</b></div>
                    <div className="fhg-kv"><span className="fhg-muted">Dates</span><b>{preview.firstDate ? `${shortDate(preview.firstDate)} – ${shortDate(preview.lastDate!)}` : "none"}</b></div>
                    <div className="fhg-kv"><span className="fhg-muted">Books start</span><b>{preview.cutoverDate ? longDate(dayAfter(preview.cutoverDate)) : "not yet"}</b></div>
                    <div className="fhg-kv"><span className="fhg-muted">Left out</span><b>{preview.counts.skipped}</b></div>
                  </section>
                )}
                <button className="fhg-btn primary wide" disabled={busy || !preview || preview.counts.ready === 0 || preview.counts.problem > 0} onClick={bringIn}>
                  {busy ? "Working…" : !preview ? "Bring them in" : preview.counts.problem > 0 ? "Fix or leave out the lines that need a look" : preview.counts.ready === 0 ? "Nothing new to bring in" : `Bring in ${preview.counts.ready} ${preview.counts.ready === 1 ? "entry" : "entries"}`}
                </button>
                {preview && preview.giftEntriesInRange > 0 && (
                  <div className="fhg-note warn" style={{ marginTop: 0 }}>Gifts already recorded here for these dates: {preview.giftEntriesInRange}. If ChurchTrac's deposits in this file are the same gifts, income would count twice. Leave those deposits out, or record the gifts in only one place.</div>
                )}
                <p className="fhg-small fhg-muted">Nothing doubles if you bring in the same file twice. The whole import can be undone later from this screen.</p>
                <button className="fhg-link small" onClick={() => setStep(1)}>Back to the names</button>
                <ErrorNote error={error} />
              </aside>
            </div>
          </>
        )}

        {step === 4 && done && (
          <div className="fhg-stack">
            <div className="fhg-note ok" role="status" style={{ marginTop: 0, display: "flex", justifyContent: "space-between", alignItems: "center", gap: 16 }}>
              <span>{done.posted} {done.posted === 1 ? "entry" : "entries"} brought in{done.entryNumbers ? ` (no. ${done.entryNumbers.first} to ${done.entryNumbers.last})` : ""}.{done.alreadyImported ? ` ${done.alreadyImported} already here, skipped.` : ""}</span>
              <a className="fhg-btn small" href="/accounting/history">See them in History</a>
            </div>
            <div className="fhg-cols">
              <div className="fhg-stack">{pastCard}<ErrorNote error={error} /></div>
              <aside className="fhg-stack">
                <section className="fhg-card">
                  <h2 className="fhg-h2" style={{ marginBottom: 8 }}>Next month</h2>
                  <p className="fhg-muted" style={{ marginBottom: 12 }}>Save a new ChurchTrac file with all dates. Lines already brought in are skipped, so only the new month comes in.</p>
                  <button className="fhg-btn primary wide" onClick={startOver}>Bring in another file</button>
                </section>
                {!startedBefore && onOpened && <button className="fhg-btn wide" onClick={onOpened}>Open the books</button>}
              </aside>
            </div>
          </div>
        )}
      </div>
    </>
  );
};

/** A report's lines typed by hand, one per line: a name, a comma, the amount. */
const TypeIn: React.FC<{ onDone: (text: string) => void }> = ({ onDone }) => {
  const [open, setOpen] = React.useState(false);
  const [text, setText] = React.useState("");
  if (!open) return <button className="fhg-link small" style={{ justifySelf: "start" }} onClick={() => setOpen(true)}>or type the totals</button>;
  return (
    <span style={{ display: "grid", gap: 6 }}>
      <textarea className="fhg-input" style={{ minHeight: 96, padding: 10 }} aria-label="Totals, one per line" placeholder={"General Fund, 13960.43\nMissions, 3530.00"} value={text} onChange={(e) => setText(e.target.value)} />
      <button className="fhg-btn small" disabled={!text.trim()} onClick={() => onDone(text)}>Use these totals</button>
    </span>
  );
};

export default ImportBooksPage;
